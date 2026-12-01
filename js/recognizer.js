// 完全オフライン手書き漢字認識エンジン ＋ タッチ／ペン対応手書きキャンバス
window.KanjiRecognizer = (function () {
  const SIZE = 32;
  const INNER = 26;
  const PAD = (SIZE - INNER) / 2;
  const SCRATCH = 48;
  const FONT_STACK =
    '"UD Digi Kyokasho N-R", "UD デジタル 教科書体 N-R", "BIZ UDPGothic", "Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif';

  const templates = [];
  const indexedSet = new Set();
  let isBuilding = false;
  let readyCallbacks = [];

  // オフスクリーンキャンバス（使い回し）
  const scratchCanvas = document.createElement("canvas");
  scratchCanvas.width = SCRATCH;
  scratchCanvas.height = SCRATCH;
  const scratchCtx = scratchCanvas.getContext("2d", { willReadFrequently: true });

  const normCanvas = document.createElement("canvas");
  normCanvas.width = SIZE;
  normCanvas.height = SIZE;
  const normCtx = normCanvas.getContext("2d", { willReadFrequently: true });

  // 3x3 ガウシアンぼかし（32x32 α配列 → Float32Array）
  function blur32(alpha) {
    const out = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y2 = y < SIZE - 1 ? y + 1 : SIZE - 1;
      for (let x = 0; x < SIZE; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x2 = x < SIZE - 1 ? x + 1 : SIZE - 1;
        const sum =
          alpha[y0 * SIZE + x0] +
          2 * alpha[y0 * SIZE + x] +
          alpha[y0 * SIZE + x2] +
          2 * alpha[y * SIZE + x0] +
          4 * alpha[y * SIZE + x] +
          2 * alpha[y * SIZE + x2] +
          alpha[y2 * SIZE + x0] +
          2 * alpha[y2 * SIZE + x] +
          alpha[y2 * SIZE + x2];
        out[y * SIZE + x] = sum / 16;
      }
    }
    return out;
  }

  // 32x32 正規化キャンバスから128次元特徴ベクトルを抽出
  // [0..63]: 8x8 空間密度, [64..127]: 4x4 x 4方向 勾配ヒストグラム
  function extractFeaturesFromNormCanvas() {
    const imgData = normCtx.getImageData(0, 0, SIZE, SIZE).data;
    const raw = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) {
      raw[i] = imgData[i * 4 + 3] / 255;
    }
    const blurred = blur32(raw);

    // 1) 8x8 密度特徴 (64 dims)
    const density = new Float32Array(64);
    for (let gy = 0; gy < 8; gy++) {
      for (let gx = 0; gx < 8; gx++) {
        let sum = 0;
        for (let dy = 0; dy < 4; dy++) {
          const row = (gy * 4 + dy) * SIZE;
          for (let dx = 0; dx < 4; dx++) {
            sum += blurred[row + gx * 4 + dx];
          }
        }
        density[gy * 8 + gx] = sum / 16;
      }
    }

    // 2) 4x4 x 4方向 Sobel勾配特徴 (64 dims)
    const orient = new Float32Array(64);
    for (let y = 1; y < SIZE - 1; y++) {
      const cy = y >> 3; // 0..3
      for (let x = 1; x < SIZE - 1; x++) {
        const cx = x >> 3; // 0..3
        const tl = blurred[(y - 1) * SIZE + (x - 1)];
        const tc = blurred[(y - 1) * SIZE + x];
        const tr = blurred[(y - 1) * SIZE + (x + 1)];
        const ml = blurred[y * SIZE + (x - 1)];
        const mr = blurred[y * SIZE + (x + 1)];
        const bl = blurred[(y + 1) * SIZE + (x - 1)];
        const bc = blurred[(y + 1) * SIZE + x];
        const br = blurred[(y + 1) * SIZE + (x + 1)];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.hypot(gx, gy);
        if (mag < 0.02) continue;

        // 線の方向（勾配に直交、0..PI）を4ビンに量子化
        let angle = Math.atan2(gy, gx) + Math.PI / 2;
        if (angle < 0) angle += Math.PI;
        if (angle >= Math.PI) angle -= Math.PI;
        const bin = Math.min(3, Math.floor((angle / Math.PI) * 4));
        orient[(cy * 4 + cx) * 4 + bin] += mag;
      }
    }

    // それぞれL2正規化して重み付け結合
    let dNorm = 0;
    for (let i = 0; i < 64; i++) dNorm += density[i] * density[i];
    dNorm = Math.sqrt(dNorm) || 1;

    let oNorm = 0;
    for (let i = 0; i < 64; i++) oNorm += orient[i] * orient[i];
    oNorm = Math.sqrt(oNorm) || 1;

    const vec = new Float32Array(128);
    let totalNorm = 0;
    for (let i = 0; i < 64; i++) {
      const v1 = (density[i] / dNorm) * 0.45;
      const v2 = (orient[i] / oNorm) * 0.55;
      vec[i] = v1;
      vec[64 + i] = v2;
      totalNorm += v1 * v1 + v2 * v2;
    }
    totalNorm = Math.sqrt(totalNorm) || 1;
    for (let i = 0; i < 128; i++) vec[i] /= totalNorm;
    return vec;
  }

  // 1文字のフォントテンプレートをインデックス化
  function indexCharacter(ch) {
    if (indexedSet.has(ch)) return;
    indexedSet.add(ch);

    scratchCtx.clearRect(0, 0, SCRATCH, SCRATCH);
    scratchCtx.fillStyle = "#000";
    scratchCtx.textAlign = "center";
    scratchCtx.textBaseline = "middle";
    scratchCtx.font = `500 34px ${FONT_STACK}`;
    scratchCtx.fillText(ch, SCRATCH / 2, SCRATCH / 2 + 1);

    const data = scratchCtx.getImageData(0, 0, SCRATCH, SCRATCH).data;
    let minX = SCRATCH, minY = SCRATCH, maxX = -1, maxY = -1;
    for (let y = 0; y < SCRATCH; y++) {
      for (let x = 0; x < SCRATCH; x++) {
        if (data[(y * SCRATCH + x) * 4 + 3] > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return;

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const maxSpan = Math.max(bw, bh, 10);
    const scale = INNER / maxSpan;
    const dw = bw * scale;
    const dh = bh * scale;
    const dx = (SIZE - dw) / 2;
    const dy = (SIZE - dh) / 2;

    normCtx.clearRect(0, 0, SIZE, SIZE);
    normCtx.drawImage(scratchCanvas, minX, minY, bw, bh, dx, dy, dw, dh);

    const vec = extractFeaturesFromNormCanvas();
    templates.push({
      ch,
      vec,
      aspect: bw / bh,
      strokes: window.KanjiBank ? window.KanjiBank.getStrokeCount(ch) : null
    });
  }

  // 全漢字辞書を非同期チャンクで構築（UIをブロックしない）
  function buildIndex(onProgress) {
    if (isBuilding || !window.KanjiBank) return;
    isBuilding = true;
    const allKanji = window.KanjiBank.getAllKanji();
    let idx = 0;
    const CHUNK = 140;

    function step() {
      const end = Math.min(idx + CHUNK, allKanji.length);
      for (; idx < end; idx++) {
        indexCharacter(allKanji[idx]);
      }
      if (onProgress) onProgress(idx / allKanji.length);
      if (idx < allKanji.length) {
        setTimeout(step, 0);
      } else {
        readyCallbacks.forEach((cb) => cb());
        readyCallbacks = [];
      }
    }
    step();
  }

  // 特定の漢字群を優先的に即時インデックス化
  function ensureIndexed(chars) {
    for (const ch of chars) {
      indexCharacter(ch);
    }
  }

  // 手書きストローク配列を認識し、上位候補を返す
  function recognize(strokes, options = {}) {
    if (!strokes || strokes.length === 0) return [];
    const topK = options.topK || 8;
    const gradeSet = options.gradeSet || null;

    // バウンディングボックス計算
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let pointCount = 0;
    for (const stroke of strokes) {
      for (const pt of stroke) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
        pointCount++;
      }
    }
    if (pointCount === 0) return [];

    const bw = Math.max(maxX - minX, 1);
    const bh = Math.max(maxY - minY, 1);
    // 単一の横線「一」などが縦に引き伸ばされないよう最小スパンを設ける
    const maxSpan = Math.max(bw, bh, 36);
    const scale = INNER / maxSpan;
    const offX = (SIZE - bw * scale) / 2 - minX * scale;
    const offY = (SIZE - bh * scale) / 2 - minY * scale;

    normCtx.clearRect(0, 0, SIZE, SIZE);
    normCtx.strokeStyle = "#000";
    normCtx.fillStyle = "#000";
    normCtx.lineWidth = 2.3;
    normCtx.lineCap = "round";
    normCtx.lineJoin = "round";

    for (const stroke of strokes) {
      if (stroke.length === 1) {
        normCtx.beginPath();
        normCtx.arc(stroke[0].x * scale + offX, stroke[0].y * scale + offY, 1.2, 0, Math.PI * 2);
        normCtx.fill();
      } else {
        normCtx.beginPath();
        normCtx.moveTo(stroke[0].x * scale + offX, stroke[0].y * scale + offY);
        for (let i = 1; i < stroke.length; i++) {
          normCtx.lineTo(stroke[i].x * scale + offX, stroke[i].y * scale + offY);
        }
        normCtx.stroke();
      }
    }

    const userVec = extractFeaturesFromNormCanvas();
    const userAspect = Math.max(bw, 8) / Math.max(bh, 8);
    const userStrokes = strokes.length;

    // 上位候補をスコア計算
    const scored = [];
    for (let t = 0; t < templates.length; t++) {
      const tpl = templates[t];
      const tv = tpl.vec;
      let dot = 0;
      for (let i = 0; i < 128; i++) {
        dot += userVec[i] * tv[i];
      }

      // 縦横比の一致度ペナルティ
      const aspectDiff = Math.abs(Math.log((userAspect + 0.18) / (tpl.aspect + 0.18)));
      let score = dot - 0.11 * Math.min(1.2, aspectDiff);

      // 画数近接ボーナス（つなげ書き許容のため緩やかなガウス）
      if (tpl.strokes) {
        const diff = userStrokes - tpl.strokes;
        score += 0.065 * Math.exp(-(diff * diff) / 7.5);
      }

      // 選択学年の漢字にほんの少しだけタイブレーク加点
      if (gradeSet && gradeSet.has(tpl.ch)) {
        score += 0.038;
      }

      scored.push({ ch: tpl.ch, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).map((s) => s.ch);
  }

  return {
    buildIndex,
    ensureIndexed,
    recognize,
    getTemplateCount: () => templates.length
  };
})();

// タッチ・スタイラス・マウス対応の手書きパッドコントローラー
window.HandwritingPad = function (canvas, callbacks = {}) {
  const ctx = canvas.getContext("2d");
  let strokes = [];
  let currentStroke = null;
  let drawing = false;
  let traceChar = null;
  let logicalSize = 260;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(180, Math.round(rect.width || 260));
    logicalSize = size;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function redraw() {
    const s = logicalSize;
    ctx.clearRect(0, 0, s, s);

    // 学習ノート風の十字ガイド点線
    ctx.save();
    ctx.strokeStyle = "rgba(66, 165, 245, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(s / 2, 8);
    ctx.lineTo(s / 2, s - 8);
    ctx.moveTo(8, s / 2);
    ctx.lineTo(s - 8, s / 2);
    ctx.stroke();
    ctx.restore();

    // ヒント（うす字なぞりガイド）
    if (traceChar) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 112, 67, 0.18)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `500 ${Math.round(s * 0.72)}px "UD Digi Kyokasho N-R", "BIZ UDPGothic", "Hiragino Sans", "Yu Gothic", sans-serif`;
      ctx.fillText(traceChar, s / 2, s / 2 + s * 0.03);
      ctx.restore();
    }

    // ユーザーのストローク描画
    ctx.save();
    ctx.strokeStyle = "#263238";
    ctx.fillStyle = "#263238";
    ctx.lineWidth = Math.max(5.5, s * 0.028);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const allStrokes = currentStroke ? strokes.concat([currentStroke]) : strokes;
    for (const stroke of allStrokes) {
      if (stroke.length === 0) continue;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(stroke[0].x, stroke[0].y);
        for (let i = 1; i < stroke.length - 1; i++) {
          const midX = (stroke[i].x + stroke[i + 1].x) / 2;
          const midY = (stroke[i].y + stroke[i + 1].y) / 2;
          ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, midX, midY);
        }
        const last = stroke[stroke.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function getPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    drawing = true;
    const pt = getPoint(e);
    currentStroke = [pt];
    redraw();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drawing || !currentStroke) return;
    e.preventDefault();
    const pt = getPoint(e);
    const prev = currentStroke[currentStroke.length - 1];
    if (Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 2.5) {
      currentStroke.push(pt);
      redraw();
    }
  });

  function finishStroke(e) {
    if (!drawing) return;
    drawing = false;
    if (currentStroke && currentStroke.length > 0) {
      strokes.push(currentStroke);
      currentStroke = null;
      redraw();
      if (callbacks.onStrokeEnd) callbacks.onStrokeEnd(strokes);
    }
  }

  canvas.addEventListener("pointerup", finishStroke);
  canvas.addEventListener("pointercancel", finishStroke);

  window.addEventListener("resize", () => {
    resize();
  });

  resize();

  return {
    resize,
    redraw,
    getStrokes: () => strokes.map((s) => s.slice()),
    setStrokes: (next) => {
      strokes = (next || []).map((s) => s.slice());
      currentStroke = null;
      redraw();
    },
    undo: () => {
      if (strokes.length === 0) return false;
      strokes.pop();
      redraw();
      if (callbacks.onStrokeEnd) callbacks.onStrokeEnd(strokes);
      return true;
    },
    clear: () => {
      strokes = [];
      currentStroke = null;
      redraw();
      if (callbacks.onStrokeEnd) callbacks.onStrokeEnd(strokes);
    },
    setTraceChar: (ch) => {
      traceChar = ch || null;
      redraw();
    }
  };
};
