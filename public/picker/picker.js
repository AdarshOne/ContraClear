// Google's Drive picker, in a window of its own. Google's script runs only here, cut off from the ContraClear window
// (which holds the unlocked contracts); all that goes back is the files the person picked, over a same-site channel.
(function () {
  window.opener = null;
  var q = new URLSearchParams(location.hash.slice(1)); history.replaceState(null, '', location.pathname);
  var token = q.get('access_token'), state = q.get('state'), key = q.get('key'), app = q.get('app'), ch = new BroadcastChannel('cc.drive'), sent = false;
  var say = function (t) { document.getElementById('s').textContent = t; };
  var done = function (m) { if (sent) return; sent = true; m.state = state; ch.postMessage(m); say('You can close this window and go back to ContraClear.'); setTimeout(function () { window.close(); }, 60); };
  addEventListener('pagehide', function () { done({ cancelled: true }); });
  if (!token || !state) return say('This window opens from ContraClear. You can close it.');
  var GDOC = 'application/vnd.google-apps.document', DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  async function get(d) {
    var doc = d.mimeType === GDOC, base = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(d.id);
    var r = await fetch(doc ? base + '/export?mimeType=' + encodeURIComponent(DOCX) : base + '?alt=media&supportsAllDrives=true', { headers: { authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error(String(r.status));
    var name = d.name || 'Contract'; if (doc && !/\.docx$/i.test(name)) name += '.docx'; return new File([await r.blob()], name, { type: doc ? DOCX : d.mimeType });
  }
  async function picked(docs) {
    var files = [], failed = [];
    for (var i = 0; i < docs.length; i++) { say('Copying ' + (i + 1) + ' of ' + docs.length + ' to this device…'); try { files.push(await get(docs[i])); } catch (e) { failed.push(docs[i].name || 'A file'); } }
    done({ files: files, failed: failed });
  }
  var s = document.createElement('script'); s.src = 'https://apis.google.com/js/api.js'; s.onerror = function () { done({ error: 'load' }); };
  s.onload = function () { gapi.load('picker', { onerror: function () { done({ error: 'load' }); }, callback: function () {
    var P = google.picker, view = new P.DocsView(P.ViewId.DOCS).setMimeTypes(['application/pdf', DOCX, GDOC].join(',')).setMode(P.DocsViewMode.LIST).setIncludeFolders(true);
    new P.PickerBuilder().addView(view).enableFeature(P.Feature.MULTISELECT_ENABLED).setTitle('Choose signed contracts').setOAuthToken(token).setDeveloperKey(key).setAppId(app).setSize(innerWidth - 24, innerHeight - 24)
      .setCallback(function (r) { if (r.action === P.Action.PICKED) picked(r.docs); else if (r.action === P.Action.CANCEL) done({ cancelled: true }); }).build().setVisible(true); } }); };
  document.head.appendChild(s);
})();
