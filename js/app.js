// 手書き漢字ドリル メインゲームコントローラー
(function () {
  const SESSION_SECONDS = 90; // 1分30秒
  const POINTS_PER_CORRECT = 100;

  // DOM 要素
  const screens = {
    start: document.getElementById("screen-start"),
    play: document.getElementById("screen-play"),
    result: document.getElementById("screen-result")
  };

  const gradeGrid = document.getElementById("grade-grid");
  const btnGradeAll = document.getElementById("btn-grade-all");
  const gradeAllCount = document.getElementById("grade-all-count");
  const totalCountBadge = document.getElementById("total-count-badge");
  const selectedGradeSummary = document.getElementById("selected-grade-summary");
  const btnStartGame = document.getElementById("btn-start-game");

  const muteButtons = document.querySelectorAll(".mute-btn");
  const btnQuit = document.getElementById("btn-quit");
  const hudGradeBadge = document.getElementById("hud-grade-badge");
  const hudTimer = document.getElementById("hud-timer");
  const hudTimerWrap = hudTimer.parentElement;
  const timerBarFill = document.getElementById("timer-bar-fill");
  const hudScore = document.getElementById("hud-score");

  const questionNumberEl = document.getElementById("question-number");
  const reviewProgressEl = document.getElementById("review-progress");
  const sentenceDisplay = document.getElementById("sentence-display");
  const answerSlotsEl = document.getElementById("answer-slots");
  const hintBanner = document.getElementById("hint-banner");
  const hintText = document.getElementById("hint-text");

  const drawCanvas = document.getElementById("draw-canvas");
  const canvasGuideLabel = document.getElementById("canvas-guide-label");
  const btnUndo = document.getElementById("btn-undo");
  const btnClear = document.getElementById("btn-clear");
  const btnHint = document.getElementById("btn-hint");
  const candidatesList = document.getElementById("candidates-list");

  const btnSkip = document.getElementById("btn-skip");
  const btnCheck = document.getElementById("btn-check");

  const feedbackOverlay = document.getElementById("feedback-overlay");
  const feedbackCard = document.getElementById("feedback-card");
  const feedbackSymbol = document.getElementById("feedback-symbol");
  const feedbackTitle = document.getElementById("feedback-title");
  const feedbackAnswer = document.getElementById("feedback-answer");

  const resultModeBadge = document.getElementById("result-mode-badge");
  const resultHeadline = document.getElementById("result-headline");
  const resultScore = document.getElementById("result-score");
  const resultCorrectCount = document.getElementById("result-correct-count");
  const resultMistakeCount = document.getElementById("result-mistake-count");
  const mistakesBadge = document.getElementById("mistakes-badge");
  const mistakesList = document.getElementById("mistakes-list");
  const btnReviewMistakes = document.getElementById("btn-review-mistakes");
  const btnRetrySame = document.getElementById("btn-retry-same");
  const btnBackHome = document.getElementById("btn-back-home");

  // ゲーム状態
  let selectedGrade = 1;
  let isReviewMode = false;
  let questionQueue = [];
  let queueIndex = 0;
  let currentQuestion = null;

  let score = 0;
  let correctCount = 0;
  let mistakes = []; // { question, reason: 'wrong' | 'skip', userAnswer }
  let timeLeft = SESSION_SECONDS;
  let timerId = null;
  let feedbackTimerId = null;
  let isLocked = false;

  // 現在の問題の各文字スロット状態
  let activeSlot = 0;
  let slotStates = []; // [{ strokes: [], candidates: [], selectedChar: "" }]
  let hintLevel = 0; // 0: なし, 1: 画数・書き順ヒント, 2: うす字なぞりガイド

  // 手書きパッド初期化
  const pad = window.HandwritingPad(drawCanvas, {
    onStrokeEnd: handleStrokeEnd
  });

  // オフライン手書き認識辞書をバックグラウンド構築
  window.KanjiRecognizer.buildIndex();

  // 配列シャッフル
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showScreen(name) {
    Object.keys(screens).forEach((key) => {
      screens[key].classList.toggle("active", key === name);
    });
    if (name === "play") {
      requestAnimationFrame(() => pad.resize());
    }
  }

  function syncMuteUI() {
    const icon = window.SoundFX.isMuted() ? "🔇" : "🔊";
    muteButtons.forEach((b) => (b.textContent = icon));
  }

  // ========== スタート画面構築 ==========
  function renderGradeSelector() {
    const grades = window.KanjiBank.getGrades();
    const total = window.KanjiBank.getTotalQuestionCount();
    totalCountBadge.textContent = `全${total}問収録`;
    gradeAllCount.textContent = `全${total}問からランダム`;

    gradeGrid.innerHTML = "";
    grades.forEach((g) => {
      const qCount = window.KanjiBank.getQuestions(g.id).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "grade-card" + (selectedGrade === g.id ? " selected" : "");
      btn.style.setProperty("--grade-color", g.color);
      btn.dataset.grade = String(g.id);
      btn.innerHTML = `
        <span class="grade-short">${g.short}</span>
        <span class="grade-count">${qCount}問</span>
        <span class="grade-mode-tag">${g.badge}</span>
      `;
      btn.addEventListener("click", () => {
        window.SoundFX.playTap();
        selectGrade(g.id);
      });
      gradeGrid.appendChild(btn);
    });

    updateGradeSummary();
  }

  function selectGrade(gradeId) {
    selectedGrade = gradeId;
    document.querySelectorAll(".grade-card").forEach((el) => {
      el.classList.toggle("selected", Number(el.dataset.grade) === gradeId);
    });
    btnGradeAll.classList.toggle("selected", gradeId === "all");
    updateGradeSummary();
  }

  function updateGradeSummary() {
    if (selectedGrade === "all") {
      const total = window.KanjiBank.getTotalQuestionCount();
      selectedGradeSummary.textContent = `全学年ミックス（小1〜中3・${total}問から出題）`;
      return;
    }
    const info = window.KanjiBank.getGradeInfo(selectedGrade);
    const count = window.KanjiBank.getQuestions(selectedGrade).length;
    selectedGradeSummary.textContent = `${info.label}（${info.badge}・${count}問）`;
  }

  // ========== ゲーム開始 ==========
  function startSession(reviewQuestions = null) {
    window.SoundFX.playTap();
    isReviewMode = Array.isArray(reviewQuestions) && reviewQuestions.length > 0;

    const source = isReviewMode
      ? reviewQuestions
      : window.KanjiBank.getQuestions(selectedGrade);

    questionQueue = shuffle(source);
    queueIndex = 0;
    score = 0;
    correctCount = 0;
    mistakes = [];
    timeLeft = SESSION_SECONDS;
    isLocked = false;

    // 出題する漢字を確実に即時インデックス化
    const priorityChars = [];
    questionQueue.forEach((q) => q.chars.forEach((c) => priorityChars.push(c)));
    window.KanjiRecognizer.ensureIndexed(priorityChars);

    // HUD 初期化
    if (isReviewMode) {
      hudGradeBadge.textContent = "🔥 復習";
      hudGradeBadge.classList.add("review-mode");
    } else if (selectedGrade === "all") {
      hudGradeBadge.textContent = "全学年";
      hudGradeBadge.classList.remove("review-mode");
    } else {
      const info = window.KanjiBank.getGradeInfo(selectedGrade);
      hudGradeBadge.textContent = info.short;
      hudGradeBadge.classList.remove("review-mode");
    }

    hudScore.textContent = "0点";
    updateTimerUI();
    showScreen("play");
    loadNextQuestion();
    startTimer();
  }

  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      timeLeft -= 1;
      updateTimerUI();

      if (timeLeft > 0 && timeLeft <= 10) {
        window.SoundFX.playTick(timeLeft <= 5);
      }

      if (timeLeft <= 0) {
        finishSession("timeup");
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTimerUI() {
    const mins = Math.floor(Math.max(0, timeLeft) / 60);
    const secs = Math.max(0, timeLeft) % 60;
    hudTimer.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    const pct = Math.max(0, (timeLeft / SESSION_SECONDS) * 100);
    timerBarFill.style.width = `${pct}%`;

    hudTimerWrap.classList.remove("warning", "danger");
    timerBarFill.classList.remove("warning", "danger");
    if (timeLeft <= 10) {
      hudTimerWrap.classList.add("danger");
      timerBarFill.classList.add("danger");
    } else if (timeLeft <= 25) {
      hudTimerWrap.classList.add("warning");
      timerBarFill.classList.add("warning");
    }
  }

  // ========== 問題ロード ==========
  function loadNextQuestion() {
    // 復習モードで全問解き終えたら終了
    if (isReviewMode && queueIndex >= questionQueue.length) {
      finishSession("review_complete");
      return;
    }
    // 通常モードで1周したら再シャッフルして続行
    if (queueIndex >= questionQueue.length) {
      questionQueue = shuffle(questionQueue);
      queueIndex = 0;
    }

    currentQuestion = questionQueue[queueIndex];
    queueIndex += 1;

    questionNumberEl.textContent = `第 ${correctCount + mistakes.length + 1} 問`;
    if (isReviewMode) {
      reviewProgressEl.textContent = `復習のこり ${questionQueue.length - queueIndex + 1} 問`;
    } else {
      const info = window.KanjiBank.getGradeInfo(currentQuestion.grade);
      reviewProgressEl.textContent = `${info.short}・${currentQuestion.chars.length}文字`;
    }

    // 1行の例文で対象だけひらがなヒント表示
    const escaped = currentQuestion.sentence
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const formatted = escaped.replace(
      /【([^】]+)】/,
      '<span class="target-hiragana">$1</span>'
    );
    sentenceDisplay.innerHTML = formatted;

    // 文字スロット初期化（1文字 or 2文字熟語）
    slotStates = currentQuestion.chars.map(() => ({
      strokes: [],
      candidates: [],
      selectedChar: ""
    }));
    activeSlot = 0;
    hintLevel = 0;

    resetHintUI();
    renderSlots();
    syncCanvasToActiveSlot();
    renderCandidates();
  }

  function renderSlots() {
    answerSlotsEl.innerHTML = "";
    const isMulti = slotStates.length > 1;
    slotStates.forEach((st, idx) => {
      const box = document.createElement("button");
      box.type = "button";
      box.className = "slot-box" + (idx === activeSlot ? " active" : "");
      const label = isMulti ? `${idx + 1}文字目` : "こたえ";
      const ch = st.selectedChar || "？";
      const emptyClass = st.selectedChar ? "" : " empty";
      box.innerHTML = `
        <span class="slot-label">${label}</span>
        <span class="slot-char${emptyClass}">${ch}</span>
      `;
      box.addEventListener("click", () => {
        if (activeSlot === idx) return;
        window.SoundFX.playTap();
        switchSlot(idx);
      });
      answerSlotsEl.appendChild(box);
    });
  }

  function switchSlot(idx) {
    slotStates[activeSlot].strokes = pad.getStrokes();
    activeSlot = idx;
    renderSlots();
    syncCanvasToActiveSlot();
    renderCandidates();
    if (hintLevel === 2) {
      pad.setTraceChar(currentQuestion.chars[activeSlot]);
    }
  }

  function syncCanvasToActiveSlot() {
    const st = slotStates[activeSlot];
    pad.setStrokes(st.strokes);
    pad.setTraceChar(hintLevel === 2 ? currentQuestion.chars[activeSlot] : null);
    canvasGuideLabel.classList.toggle("hidden", st.strokes.length > 0 || hintLevel === 2);
  }

  // ========== 手書き認識 & 候補表示 ==========
  function handleStrokeEnd(strokes) {
    if (!currentQuestion) return;
    const st = slotStates[activeSlot];
    st.strokes = strokes.map((s) => s.slice());
    canvasGuideLabel.classList.toggle("hidden", st.strokes.length > 0 || hintLevel === 2);

    if (st.strokes.length === 0) {
      st.candidates = [];
      st.selectedChar = "";
      renderSlots();
      renderCandidates();
      return;
    }

    const gradeSet = window.KanjiBank.getGradeKanjiSet(currentQuestion.grade);
    const candidates = window.KanjiRecognizer.recognize(st.strokes, {
      topK: 8,
      gradeSet
    });
    st.candidates = candidates;
    // 最有力候補を自動選択（他の候補をタップして変更可能）
    st.selectedChar = candidates[0] || "";
    renderSlots();
    renderCandidates();
  }

  function renderCandidates() {
    const st = slotStates[activeSlot];
    candidatesList.innerHTML = "";
    if (!st || st.candidates.length === 0) {
      candidatesList.innerHTML =
        '<div class="candidates-placeholder">文字を書くと ここに こうほ が でるよ</div>';
      return;
    }

    st.candidates.forEach((ch) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cand-btn" + (st.selectedChar === ch ? " selected" : "");
      btn.textContent = ch;
      btn.addEventListener("click", () => {
        window.SoundFX.playTap();
        st.selectedChar = ch;
        renderSlots();
        renderCandidates();

        // 2文字熟語で1文字目を選んだ直後、2文字目が未入力なら自動で2文字目へ移動しやすくする
        if (slotStates.length > 1 && activeSlot === 0 && !slotStates[1].selectedChar) {
          setTimeout(() => {
            if (!isLocked && activeSlot === 0 && !slotStates[1].selectedChar) {
              switchSlot(1);
            }
          }, 180);
        }
      });
      candidatesList.appendChild(btn);
    });
  }

  // ========== ヒント機能（画数・書き順ヒント → うす字ガイド） ==========
  function resetHintUI() {
    hintLevel = 0;
    hintBanner.classList.add("hidden");
    btnHint.classList.remove("active-trace");
    btnHint.textContent = "💡 ヒント";
    pad.setTraceChar(null);
  }

  function toggleHint() {
    if (!currentQuestion) return;
    window.SoundFX.playTap();
    hintLevel = (hintLevel + 1) % 3;

    if (hintLevel === 0) {
      resetHintUI();
      canvasGuideLabel.classList.toggle("hidden", slotStates[activeSlot].strokes.length > 0);
      return;
    }

    const strokeInfo = currentQuestion.strokes
      .map((n, i) => (currentQuestion.chars.length > 1 ? `${i + 1}文字目:${n}画` : `${n}画`))
      .join(" / ");

    hintBanner.classList.remove("hidden");
    if (hintLevel === 1) {
      hintText.textContent = `画数: ${strokeInfo} ｜ ${currentQuestion.hint}`;
      btnHint.textContent = "👁 うす字ガイド";
      btnHint.classList.remove("active-trace");
      pad.setTraceChar(null);
    } else {
      hintText.textContent = `うす字ガイド表示中（${strokeInfo}）なぞって練習してみよう！`;
      btnHint.textContent = "💡 ヒント消す";
      btnHint.classList.add("active-trace");
      pad.setTraceChar(currentQuestion.chars[activeSlot]);
      canvasGuideLabel.classList.add("hidden");
    }
  }

  // ========== 判定・パス ==========
  function handleCheck() {
    if (isLocked || !currentQuestion) return;

    // 2文字熟語で片方が未入力なら、そのスロットへ誘導して誤判定を防ぐ
    if (slotStates.length > 1) {
      const emptyIdx = slotStates.findIndex((s) => !s.selectedChar);
      const hasAny = slotStates.some((s) => !!s.selectedChar);
      if (hasAny && emptyIdx !== -1) {
        window.SoundFX.playTap();
        switchSlot(emptyIdx);
        hintBanner.classList.remove("hidden");
        hintText.textContent = `${emptyIdx + 1}文字目も書いて、こうほを選んでね！`;
        return;
      }
    }

    const userAnswer = slotStates.map((s) => s.selectedChar || "").join("");
    if (!userAnswer) {
      // 何も書かれていない場合は軽く知らせる
      window.SoundFX.playWrong();
      hintBanner.classList.remove("hidden");
      hintText.textContent = "まずは手書き枠に漢字を書いて、こうほを選んでね！";
      return;
    }

    isLocked = true;
    const isCorrect = userAnswer === currentQuestion.answer;

    if (isCorrect) {
      score += POINTS_PER_CORRECT;
      correctCount += 1;
      hudScore.textContent = `${score}点`;
      window.SoundFX.playCorrect();
      showFeedback("correct", "◯", `せいかい！ +${POINTS_PER_CORRECT}点`, currentQuestion.answer, 680);
    } else {
      mistakes.push({
        question: currentQuestion,
        reason: "wrong",
        userAnswer
      });
      window.SoundFX.playWrong();
      showFeedback("wrong", "✕", "おしい！ 間違いリストに追加", `こたえ：${currentQuestion.answer}`, 1150);
    }
  }

  function handleSkip() {
    if (isLocked || !currentQuestion) return;
    isLocked = true;
    mistakes.push({
      question: currentQuestion,
      reason: "skip",
      userAnswer: ""
    });
    window.SoundFX.playWrong();
    showFeedback("skip", "パス", "間違いリストに追加したよ", `こたえ：${currentQuestion.answer}`, 1050);
  }

  function showFeedback(type, symbol, title, answerText, durationMs) {
    feedbackCard.className = "feedback-card is-" + type;
    feedbackSymbol.textContent = symbol;
    feedbackTitle.textContent = title;
    feedbackAnswer.textContent = answerText;
    feedbackOverlay.classList.remove("hidden");

    if (feedbackTimerId !== null) clearTimeout(feedbackTimerId);
    feedbackTimerId = setTimeout(() => {
      feedbackTimerId = null;
      feedbackOverlay.classList.add("hidden");
      isLocked = false;
      if (timeLeft > 0) {
        loadNextQuestion();
      }
    }, durationMs);
  }

  // ========== 終了・結果画面 ==========
  function finishSession(reason) {
    stopTimer();
    if (feedbackTimerId !== null) {
      clearTimeout(feedbackTimerId);
      feedbackTimerId = null;
    }
    isLocked = false;
    feedbackOverlay.classList.add("hidden");
    window.SoundFX.playFinish();

    if (reason === "review_complete") {
      resultModeBadge.textContent = "復習完了！";
      resultHeadline.textContent =
        mistakes.length === 0 ? "パーフェクト！全部クリア🎉" : "復習おつかれさま！";
    } else {
      resultModeBadge.textContent = isReviewMode ? "復習タイムアップ！" : "タイムアップ！";
      if (correctCount > 0 && mistakes.length === 0) {
        resultHeadline.textContent = "ミスなし！すごいね🎉";
      } else if (score >= 800) {
        resultHeadline.textContent = "漢字マスター級の大活躍！✨";
      } else if (score >= 400) {
        resultHeadline.textContent = "いい調子！よくがんばったね！";
      } else {
        resultHeadline.textContent = "おつかれさま！次はもっと伸びるよ！";
      }
    }

    resultScore.textContent = String(score);
    resultCorrectCount.textContent = `${correctCount}問`;
    resultMistakeCount.textContent = `${mistakes.length}問`;
    mistakesBadge.textContent = `${mistakes.length}問`;

    renderMistakesList();
    showScreen("result");
  }

  function renderMistakesList() {
    mistakesList.innerHTML = "";
    if (mistakes.length === 0) {
      mistakesList.innerHTML =
        '<div class="mistake-empty">間違えた問題はありません！すばらしい👏</div>';
      btnReviewMistakes.classList.add("hidden");
      return;
    }

    btnReviewMistakes.classList.remove("hidden");
    btnReviewMistakes.textContent = `🔥 間違えた ${mistakes.length} 問だけ復習する（1分30秒）`;

    mistakes.forEach((m) => {
      const q = m.question;
      const item = document.createElement("div");
      item.className = "mistake-item";

      const sentenceWithReading = q.sentence.replace(/【([^】]+)】/, "【$1】");
      const reasonTag = m.reason === "skip" ? "パス" : `回答: ${m.userAnswer || "なし"}`;
      item.innerHTML = `
        <div class="mistake-left">
          <div class="mistake-sentence">${sentenceWithReading}</div>
          <div class="mistake-hint">${reasonTag} ／ ${q.hint}</div>
        </div>
        <div class="mistake-answer-box">
          <span class="mistake-reading">${q.reading}</span>
          <span class="mistake-kanji">${q.answer}</span>
        </div>
      `;
      mistakesList.appendChild(item);
    });
  }

  // ========== イベント登録 ==========
  btnGradeAll.addEventListener("click", () => {
    window.SoundFX.playTap();
    selectGrade("all");
  });

  btnStartGame.addEventListener("click", () => startSession(null));

  muteButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      window.SoundFX.toggleMute();
      syncMuteUI();
    });
  });

  btnQuit.addEventListener("click", () => {
    stopTimer();
    if (feedbackTimerId !== null) {
      clearTimeout(feedbackTimerId);
      feedbackTimerId = null;
    }
    isLocked = false;
    feedbackOverlay.classList.add("hidden");
    window.SoundFX.playTap();
    showScreen("start");
  });

  btnUndo.addEventListener("click", () => {
    window.SoundFX.playTap();
    pad.undo();
  });

  btnClear.addEventListener("click", () => {
    window.SoundFX.playTap();
    pad.clear();
  });

  btnHint.addEventListener("click", toggleHint);
  btnCheck.addEventListener("click", handleCheck);
  btnSkip.addEventListener("click", handleSkip);

  btnReviewMistakes.addEventListener("click", () => {
    const reviewQuestions = mistakes.map((m) => m.question);
    startSession(reviewQuestions);
  });

  btnRetrySame.addEventListener("click", () => startSession(null));

  btnBackHome.addEventListener("click", () => {
    window.SoundFX.playTap();
    showScreen("start");
  });

  // 初期描画
  renderGradeSelector();
  syncMuteUI();
})();
