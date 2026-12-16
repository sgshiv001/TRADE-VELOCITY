const REQUEST_WINDOW_SECONDS = 90;

function doPost(event) {
  const body = event?.postData?.contents;
  if (typeof body !== 'string' || body.length > 2048) return jsonReply('invalid');

  let request;
  try {
    request = JSON.parse(body);
  } catch {
    return jsonReply('invalid');
  }
  if (typeof request?.payload !== 'string' || typeof request?.signature !== 'string'
      || !/^[a-f0-9]{64}$/.test(request.signature)) return jsonReply('invalid');

  const properties = PropertiesService.getScriptProperties();
  const key = properties.getProperty('APPS_SCRIPT_EMAIL_KEY');
  if (!key || !verifySignature(request.payload, request.signature, key)) return jsonReply('unauthorized');

  let message;
  try {
    message = JSON.parse(request.payload);
  } catch {
    return jsonReply('invalid');
  }
  if (typeof message?.email !== 'string' || message.email.length > 254
      || !/^[^\s<>,;:@]+@[a-z0-9.-]+\.[a-z0-9-]{2,63}$/i.test(message.email)
      || typeof message.code !== 'string' || !/^\d{6}$/.test(message.code)
      || typeof message.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(message.nonce)
      || !Number.isSafeInteger(message.sent_at)) return jsonReply('invalid');

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - message.sent_at) > REQUEST_WINDOW_SECONDS) return jsonReply('expired');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2500)) return jsonReply('busy');
  try {
    const previous = JSON.parse(properties.getProperty('recentSignupRequests') || '{}');
    const recent = Object.fromEntries(Object.entries(previous).filter(([, expires]) => expires >= now));
    if (Object.hasOwn(recent, message.nonce)) return jsonReply('duplicate');
    if (MailApp.getRemainingDailyQuota() < 1) return jsonReply('quota');

    recent[message.nonce] = message.sent_at + REQUEST_WINDOW_SECONDS;
    properties.setProperty('recentSignupRequests', JSON.stringify(recent));
    MailApp.sendEmail({
      to: message.email,
      subject: 'Verify your TradeVelocity email',
      body: `Your TradeVelocity signup code is ${message.code}. It expires in 10 minutes.\n\nIf you did not request a TradeVelocity account, you can ignore this email.`,
      name: 'TradeVelocity',
    });
    return jsonReply();
  } catch {
    return jsonReply('send_failed');
  } finally {
    lock.releaseLock();
  }
}

function verifySignature(payload, signature, key) {
  const expected = Utilities.computeHmacSha256Signature(payload, key, Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  return difference === 0;
}

function jsonReply(error) {
  const response = error ? { ok: false, error } : { ok: true };
  return ContentService.createTextOutput(JSON.stringify(response)).setMimeType(ContentService.MimeType.JSON);
}
