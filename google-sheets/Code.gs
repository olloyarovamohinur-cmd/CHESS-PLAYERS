/**
 * Video Studio Google Sheets event logger.
 * Paste this file into a PRIVATE Google Apps Script project.
 * Configure SPREADSHEET_ID and WEBHOOK_SECRET in Script Properties.
 */
function doPost(e) {
  try {
    const properties = PropertiesService.getScriptProperties();
    const expected = properties.getProperty("WEBHOOK_SECRET") || "";
    const spreadsheetId = properties.getProperty("SPREADSHEET_ID") || "";
    if (!expected || !spreadsheetId) return output({ ok: false, error: "Logger is not configured" });
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!constantTimeEqual(String(body.secret || ""), expected)) {
      return output({ ok: false, error: "Unauthorized" });
    }
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    let sheet = spreadsheet.getSheetByName("Events");
    if (!sheet) sheet = spreadsheet.insertSheet("Events");
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(["Timestamp", "Event", "User ID", "Email", "Provider", "Order ID", "Plan", "Amount UZS", "Task ID", "Status", "Details"]);
      sheet.setFrozenRows(1);
    }
    const payload = body.payload || {};
    sheet.appendRow([
      new Date(),
      String(body.event || "unknown"),
      String(payload.user_id || ""),
      String(payload.email || ""),
      String(payload.provider || ""),
      String(payload.order_id || ""),
      String(payload.plan_id || ""),
      Number(payload.amount_uzs || 0),
      String(payload.task_id || ""),
      String(payload.status || ""),
      JSON.stringify(payload).slice(0, 40000)
    ]);
    return output({ ok: true });
  } catch (error) {
    return output({ ok: false, error: String(error && error.message || error) });
  }
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
function output(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
