(function () {
  const form = document.querySelector('#report-form');
  const grade = document.querySelector('#grade');
  const teacherField = document.querySelector('#teacher-field');
  const analyzeButton = document.querySelector('#analyze-button');
  const thinking = document.querySelector('#thinking');
  const resultPanel = document.querySelector('#result-panel');
  const resultTitle = document.querySelector('#result-title');
  const resultText = document.querySelector('#result-text');
  const resultMeta = document.querySelector('#result-meta');
  const followUpSection = document.querySelector('#follow-up-section');
  const followUp = document.querySelector('#follow-up');
  const guidanceButton = document.querySelector('#guidance-button');
  const saveButton = document.querySelector('#save-button');
  const savedList = document.querySelector('#saved-list');
  const teacherPrompt = document.querySelector('#teacher-prompt');
  const statusMessage = document.querySelector('#status-message');
  let latestReport = null;
  let latestQuestions = '';
  let answerHistory = [];

  const teacherGuidance = {
    urgent: {
      title: 'Get help right now.',
      body: 'Move away from danger, do not confront anyone, and tell a trusted adult immediately. Call 911 if someone may be hurt soon.',
    },
    physical: {
      title: 'You deserve help staying safe.',
      body: 'Stay with a trusted adult and explain what happened. If anyone is hurt or the danger is happening now, get emergency help.',
    },
    identity: {
      title: 'Your identity deserves respect.',
      body: 'Show the exact words or actions to a teacher, counselor, parent, or administrator and ask what school complaint steps are available.',
    },
    online: {
      title: 'Keep online harm from spreading.',
      body: 'Do not reply or forward the message. Save it if safe, then block or report the account and show it to a trusted adult.',
    },
    repeated: {
      title: 'A repeated problem is worth reporting.',
      body: 'Write down dates, places, words, and witnesses if you can. Show the record to a trusted adult and ask what support can help next.',
    },
    general: {
      title: 'It is okay to ask for help.',
      body: 'Tell a teacher, counselor, or trusted adult what happened, especially if you feel unsafe or are unsure what to do. You can show them what you wrote.',
    },
  };

  function showMessage(message, kind) {
    statusMessage.textContent = message;
    statusMessage.className = `message ${kind || ''}`;
  }

  function renderTeacherPrompt(focus) {
    const guidance = teacherGuidance[focus] || teacherGuidance.general;
    const title = document.createElement('strong');
    title.textContent = guidance.title;
    teacherPrompt.replaceChildren(title, document.createTextNode(` ${guidance.body}`));
  }

  function updateTeacherField() {
    const needsTeacher = grade.value === 'unknown';
    teacherField.hidden = !needsTeacher;
    document.querySelector('#teacher-name').required = needsTeacher;
  }

  function setBusy(isBusy, button) {
    analyzeButton.disabled = isBusy;
    guidanceButton.disabled = isBusy;
    if (button) button.disabled = isBusy;
    thinking.hidden = !isBusy;
  }

  function getFormData() {
    return {
      firstName: document.querySelector('#first-name').value.trim(),
      grade: grade.value,
      teacherName: document.querySelector('#teacher-name').value.trim(),
      roomNumber: document.querySelector('#room-number').value.trim(),
      report: document.querySelector('#description').value.trim(),
    };
  }

  async function askAI(stage, button) {
    const data = getFormData();
    if (data.report.length < 5) {
      showMessage('Please describe what happened in a few words first.', 'error');
      document.querySelector('#description').focus();
      return;
    }

    teacherPrompt.hidden = false;
    setBusy(true, button);
    showMessage('', '');
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          stage,
          followUp: followUp.value.trim(),
          previousAnswers: answerHistory.slice(-6),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        const apiError = result.error && typeof result.error === 'object'
          ? result.error
          : { message: result.error };
        const clientError = new Error(apiError.message || 'The AI could not answer right now.');
        clientError.fix = apiError.fix || '';
        throw clientError;
      }

      latestReport = data;
      if (result.text) {
        answerHistory = [...answerHistory, result.text].slice(-6);
      }
      renderTeacherPrompt(result.focus);
      if (stage === 'questions') {
        latestQuestions = result.text;
        resultTitle.textContent = 'Questions from the AI';
        resultMeta.textContent = 'Answer these if you can. You can also tell a trusted adult now.';
        followUpSection.hidden = false;
        guidanceButton.hidden = false;
      } else {
        resultTitle.textContent = 'Safe next step';
        resultMeta.textContent = `AI helper: ${result.model || 'Luna'} · Double-check with a trusted adult.`;
        followUpSection.hidden = true;
        guidanceButton.hidden = true;
      }
      resultText.textContent = result.text;
      resultPanel.hidden = false;
      resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      showMessage('The AI answered. Remember: a trusted adult makes the final safety decision.', 'success');
    } catch (error) {
      if (error.fix) console.error(error.fix);
      showMessage(error.message || 'The AI could not answer right now. Please check the key and your internet connection.', 'error');
    } finally {
      setBusy(false, button);
    }
  }

  function renderSavedReports() {
    const reports = window.BullyStorage.readReports();
    savedList.replaceChildren();
    reports.forEach((report) => {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = report.sample ? 'Made-up example' : `Saved report · ${report.createdAt || 'This computer'}`;
      const detail = document.createElement('span');
      const details = [
        report.firstName || 'No first name',
        report.grade || 'Grade not listed',
        report.roomNumber ? `Room ${report.roomNumber}` : '',
        report.description,
      ].filter(Boolean);
      detail.textContent = details.join(' · ');
      item.append(title, detail);
      savedList.appendChild(item);
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    askAI('questions', analyzeButton);
  });

  grade.addEventListener('change', updateTeacherField);
  guidanceButton.addEventListener('click', () => askAI('guidance', guidanceButton));
  saveButton.addEventListener('click', () => {
    if (!latestReport) return;
    window.BullyStorage.saveReport({
      ...latestReport,
      aiQuestions: latestQuestions,
      aiGuidance: resultText.textContent,
      createdAt: new Date().toLocaleString(),
    });
    renderSavedReports();
    showMessage('Saved on this computer only for now.', 'success');
  });

  document.querySelector('#clear-saved').addEventListener('click', () => {
    window.BullyStorage.clearSavedReports();
    renderSavedReports();
    showMessage('Saved reports were cleared from this computer.', 'success');
  });

  updateTeacherField();
  renderSavedReports();
})();
