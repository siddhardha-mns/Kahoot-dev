/**
 * ============================================================
 *  FreshGradPrep x DevCatalyst — Quiz Data Logger
 *  Google Apps Script (Web App)
 * ============================================================
 *
 *  SETUP INSTRUCTIONS:
 *  1. Go to https://script.google.com and create a new project.
 *  2. Replace the default Code.gs content with this entire file.
 *  3. Click Deploy → New Deployment → Web App.
 *     - Execute as: Me
 *     - Who has access: Anyone
 *  4. Copy the Web App URL and paste it into your .env.local file:
 *     GOOGLE_SCRIPT_URL=https://script.google.com/macros/s/YOUR_ID/exec
 *  5. Restart your Next.js dev server.
 *
 *  SHEETS CREATED AUTOMATICALLY:
 *  - Quiz       — All questions with options and correct answers
 *  - Participants — Player names, join times, final scores, ranks
 *  - Answers    — Every answer: who, what, when, correct?, points
 *  - Sessions   — Game session metadata
 * ============================================================
 */

// ---- Entry Points ----

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var action = data.action;

    switch (action) {
      case 'log_quiz':
        return jsonResponse(logQuiz(data));
      case 'log_participant':
        return jsonResponse(logParticipant(data));
      case 'log_answer':
        return jsonResponse(logAnswer(data));
      case 'log_session':
        return jsonResponse(logSession(data));
      case 'log_final_results':
        return jsonResponse(logFinalResults(data));
      default:
        return jsonResponse({ error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse({ error: err.toString() });
  }
}

function doGet() {
  return jsonResponse({ status: 'ok', message: 'FreshGradPrep Quiz Logger is running.' });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---- Sheet Helpers ----

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);

  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    // Bold + freeze header row
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  return sheet;
}

// ---- Actions ----

/**
 * Log quiz questions when the host saves a quiz.
 * data: { action, sessionId, questions: [{ text, options: [4], correctIndex }] }
 */
function logQuiz(data) {
  var sheet = getOrCreateSheet('Quiz', [
    'Session ID', 'Question #', 'Question Text',
    'Option A', 'Option B', 'Option C', 'Option D',
    'Correct Answer', 'Correct Index', 'Created At'
  ]);

  var sessionId = data.sessionId || '';
  var questions = data.questions || [];
  var timestamp = new Date().toISOString();

  for (var i = 0; i < questions.length; i++) {
    var q = questions[i];
    var correctText = q.options[q.correctIndex] || '';
    sheet.appendRow([
      sessionId,
      i + 1,
      q.text,
      q.options[0] || '',
      q.options[1] || '',
      q.options[2] || '',
      q.options[3] || '',
      correctText,
      q.correctIndex,
      timestamp
    ]);
  }

  return { success: true, logged: questions.length + ' questions' };
}

/**
 * Log a participant joining.
 * data: { action, sessionId, participantId, name, joinedAt }
 */
function logParticipant(data) {
  var sheet = getOrCreateSheet('Participants', [
    'Session ID', 'Participant ID', 'Name',
    'Joined At', 'Final Score', 'Final Rank', 'Updated At'
  ]);

  var timestamp = new Date().toISOString();
  sheet.appendRow([
    data.sessionId || '',
    data.participantId || '',
    data.name || '',
    data.joinedAt ? new Date(data.joinedAt).toISOString() : timestamp,
    '', // Final score — filled in later
    '', // Final rank — filled in later
    timestamp
  ]);

  return { success: true, logged: data.name };
}

/**
 * Log an answer submission.
 * data: { action, sessionId, participantId, participantName,
 *         questionIndex, questionText, selectedOption, selectedIndex,
 *         correctOption, correctIndex, isCorrect, timeTakenMs, points }
 */
function logAnswer(data) {
  var sheet = getOrCreateSheet('Answers', [
    'Session ID', 'Participant', 'Question #', 'Question Text',
    'Selected Answer', 'Correct Answer', 'Is Correct',
    'Time Taken (ms)', 'Time Taken (s)', 'Points Earned', 'Answered At'
  ]);

  var timestamp = new Date().toISOString();
  sheet.appendRow([
    data.sessionId || '',
    data.participantName || '',
    (data.questionIndex || 0) + 1,
    data.questionText || '',
    data.selectedOption || '',
    data.correctOption || '',
    data.isCorrect ? 'YES' : 'NO',
    data.timeTakenMs || 0,
    data.timeTakenMs ? (data.timeTakenMs / 1000).toFixed(2) : '0.00',
    data.points || 0,
    timestamp
  ]);

  return { success: true };
}

/**
 * Log a game session start.
 * data: { action, sessionId, questionCount, participantCount, startedAt }
 */
function logSession(data) {
  var sheet = getOrCreateSheet('Sessions', [
    'Session ID', 'Questions', 'Participants',
    'Started At', 'Finished At', 'Winner', 'Winner Score'
  ]);

  var timestamp = new Date().toISOString();
  sheet.appendRow([
    data.sessionId || '',
    data.questionCount || 0,
    data.participantCount || 0,
    data.startedAt ? new Date(data.startedAt).toISOString() : timestamp,
    '', // Finished at — filled in later
    '', // Winner
    ''  // Winner score
  ]);

  return { success: true };
}

/**
 * Log final results — update participants with scores/ranks and session with winner.
 * data: { action, sessionId, leaderboard: [{ name, score, rank }] }
 */
function logFinalResults(data) {
  var sessionId = data.sessionId || '';
  var leaderboard = data.leaderboard || [];
  var timestamp = new Date().toISOString();

  // Update Participants sheet with final scores
  var pSheet = getOrCreateSheet('Participants', [
    'Session ID', 'Participant ID', 'Name',
    'Joined At', 'Final Score', 'Final Rank', 'Updated At'
  ]);

  var pData = pSheet.getDataRange().getValues();
  for (var i = 1; i < pData.length; i++) {
    if (pData[i][0] === sessionId) {
      var name = pData[i][2];
      // Find this participant in leaderboard
      for (var j = 0; j < leaderboard.length; j++) {
        if (leaderboard[j].name === name) {
          pSheet.getRange(i + 1, 5).setValue(leaderboard[j].score); // Final Score
          pSheet.getRange(i + 1, 6).setValue(j + 1);                // Final Rank
          pSheet.getRange(i + 1, 7).setValue(timestamp);            // Updated At
          break;
        }
      }
    }
  }

  // Update Sessions sheet with winner + finish time
  var sSheet = getOrCreateSheet('Sessions', [
    'Session ID', 'Questions', 'Participants',
    'Started At', 'Finished At', 'Winner', 'Winner Score'
  ]);

  var sData = sSheet.getDataRange().getValues();
  for (var k = 1; k < sData.length; k++) {
    if (sData[k][0] === sessionId) {
      sSheet.getRange(k + 1, 5).setValue(timestamp); // Finished At
      if (leaderboard.length > 0) {
        sSheet.getRange(k + 1, 6).setValue(leaderboard[0].name);  // Winner
        sSheet.getRange(k + 1, 7).setValue(leaderboard[0].score); // Winner Score
      }
      break;
    }
  }

  return { success: true, winner: leaderboard.length > 0 ? leaderboard[0].name : 'N/A' };
}
