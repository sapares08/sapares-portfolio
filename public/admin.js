const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tabs = { profile:'Profile & links', about:'About', skills:'Skills', projects:'Projects', experiments:'Experiments', journey:'My journey' };
const fields = {
  profile: [['name','Name'],['role','Role'],['tagline','Tagline','area'],['github','GitHub URL','url'],['linkedin','LinkedIn URL','url'],['email','Public email','email'],['showPhoto','Show hero photo','check'],['photo','Hero photo','image']],
  about: [['headline','Headline'],['body','About text','area']],
  skills: [['name','Technology'],['category','Category'],['level','Level'],['detail','Notes','area']],
  projects: [['name','Project name'],['description','Description','area'],['technologies','Technologies (comma separated)','tags'],['link','Repository URL','url'],['demo','Demo URL','url'],['logo','Project logo or cover','image'],['featured','Feature this project','check']],
  experiments: [['name','Experiment name'],['description','Description','area'],['status','Status'],['link','Link','url']],
  journey: [['title','Milestone'],['date','Date or period'],['description','Description','area']]
};
const defaults = {
  skills: () => ({name:'',category:'',level:'Known',detail:''}),
  projects: () => ({name:'',description:'',technologies:[],link:'',demo:'',logo:'',featured:false}),
  experiments: () => ({name:'',description:'',status:'',link:''}),
  journey: () => ({title:'',date:'',description:''})
};
let data, tab = 'profile', dirty = false, busy = false, recoveryAvailable = false;
function status(message) { $('#status').textContent = message; }
async function api(endpoint, method = 'GET', payload) {
  const res = await fetch('/api/' + endpoint, {
    method, headers: method === 'GET' ? {} : {'Content-Type':'application/json','X-Portfolio-Request':'1'},
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  if (res.status === 413) throw new Error('Upload is too large. Save one image at a time.');
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
function field(key, label, type, value, index) {
  const id = tab + '-' + (index ?? 'single') + '-' + key;
  const attrs = 'id="' + id + '" data-key="' + key + '" data-index="' + (index ?? '') + '"';
  const labelHtml = '<label for="' + id + '">' + esc(label) + '</label>';
  if (type === 'check') return '<label><input type="checkbox" ' + attrs + (value ? ' checked' : '') + '> ' + esc(label) + '</label>';
  if (type === 'image') return labelHtml +
    (value ? '<img class="preview-img" src="' + esc(value) + '" alt="Current image">' : '') +
    '<input type="file" accept="image/png,image/jpeg,image/webp" ' + attrs + '>' +
    (value ? '<button type="button" class="small-button" data-clear="' + key + '" data-index="' + (index ?? '') + '">Remove image</button>' : '') +
    '<p class="hint">PNG, JPEG or WebP. Images are resized before saving.</p>';
  if (type === 'area') return labelHtml + '<textarea ' + attrs + '>' + esc(value) + '</textarea>';
  return labelHtml + '<input ' + attrs + ' type="' + (type === 'url' || type === 'email' ? type : 'text') + '" value="' +
    esc(type === 'tags' ? (value || []).join(', ') : value) + '">';
}
function render() {
  $('#tabs').innerHTML = Object.entries(tabs).map(([key,label]) =>
    '<button type="button" data-tab="' + key + '" aria-current="' + (tab === key) + '">' + label + '</button>').join('');
  const list = Array.isArray(data[tab]);
  let html = '<h2>' + tabs[tab] + '</h2>';
  if (list) {
    html += data[tab].map((item,index) => '<article class="edit-item">' +
      fields[tab].map(([key,label,type]) => field(key,label,type,item[key],index)).join('') +
      '<div class="item-actions"><button class="small-button" data-move="-1" data-index="' + index + '"' + (index === 0 ? ' disabled' : '') + '>Move up</button>' +
      '<button class="small-button" data-move="1" data-index="' + index + '"' + (index === data[tab].length-1 ? ' disabled' : '') + '>Move down</button>' +
      '<button class="small-button danger" data-delete="' + index + '">Remove</button></div></article>').join('');
    html += '<button class="button secondary" data-add>Add item +</button>';
  } else {
    html += fields[tab].map(([key,label,type]) => field(key,label,type,data[tab][key])).join('');
  }
  $('#fields').innerHTML = html;
}
function itemAt(index) { return index === '' ? data[tab] : data[tab][Number(index)]; }
function markDirty() { dirty = true; status('Unsaved changes.'); }
function update(event) {
  const el = event.target;
  if (!el.dataset.key || el.type === 'file') return;
  const item = itemAt(el.dataset.index);
  const key = el.dataset.key;
  item[key] = el.type === 'checkbox' ? el.checked : key === 'technologies'
    ? el.value.split(',').map(x => x.trim()).filter(Boolean) : el.value;
  markDirty();
}
$('#fields').addEventListener('input', update);
$('#fields').addEventListener('change', async event => {
  const el = event.target;
  if (el.type !== 'file' || !el.files[0]) return;
  const file = el.files[0], currentTab = tab, index = el.dataset.index, key = el.dataset.key;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type)) return status('Choose a PNG, JPEG or WebP image.');
  if (file.size > 12 * 1024 * 1024) return status('Choose an image smaller than 12 MB.');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
    let image = canvas.toDataURL('image/webp',.86);
    for (let quality = .76; image.length > 1000000 && quality >= .36; quality -= .1)
      image = canvas.toDataURL('image/webp',quality);
    if (image.length > 1000000) throw Error('Choose a smaller image.');
    const item = index === '' ? data[currentTab] : data[currentTab][Number(index)];
    if (!item) return;
    item[key] = image; markDirty();
    if (tab === currentTab) render();
  } catch (error) { status(error.message || 'Unable to read image.'); }
});
$('#tabs').addEventListener('click', event => {
  const button = event.target.closest('[data-tab]');
  if (button) { tab = button.dataset.tab; render(); }
});
$('#fields').addEventListener('click', event => {
  const b = event.target.closest('button'); if (!b) return;
  if ('add' in b.dataset) { data[tab].push({id:crypto.randomUUID(), ...defaults[tab]()}); markDirty(); }
  else if ('delete' in b.dataset) {
    if (!confirm('Remove this item from the draft?')) return;
    data[tab].splice(Number(b.dataset.delete),1); markDirty();
  } else if ('move' in b.dataset) {
    const i = Number(b.dataset.index), j = i + Number(b.dataset.move);
    if (j < 0 || j >= data[tab].length) return;
    [data[tab][i],data[tab][j]] = [data[tab][j],data[tab][i]]; markDirty();
  } else if ('clear' in b.dataset) { itemAt(b.dataset.index)[b.dataset.clear] = ''; markDirty(); }
  else return;
  render();
});
async function openEditor() {
  data = await api('draft');
  $('#login-panel').hidden = true; $('#editor').hidden = false; render();
}
$('#login-form').addEventListener('submit', async event => {
  event.preventDefault(); status('Logging in…');
  try {
    await api('login','POST',{password:$('#password').value}); $('#password').value = '';
    await openEditor(); status('Logged in.');
  } catch (error) { status(error.message); }
});
function resetView(show) {
  $('#login-form').hidden = show;
  $('#login-description').hidden = show;
  $('#forgot-password').hidden = show;
  $('#recovery-panel').hidden = !show;
  $('#reset-form').hidden = true;
  $('#request-code').hidden = !recoveryAvailable;
  $('#recovery-description').textContent = recoveryAvailable
    ? 'Send a one-time code to the registered recovery email.'
    : 'Email recovery has not been configured on this server yet.';
  $('#setup-note').hidden = true;
  $('#reset-form').reset();
  $('#password').value = '';
  status('');
  if (show && recoveryAvailable) $('#request-code').focus();
}
$('#forgot-password').addEventListener('click', () => resetView(true));
$('#back-to-login').addEventListener('click', () => resetView(false));
$('#request-code').addEventListener('click', async () => {
  const button = $('#request-code');
  button.disabled = true; status('Sending code…');
  try {
    await api('request-reset','POST',{});
    $('#reset-form').hidden = false;
    $('#recovery-description').textContent = 'Enter the code from your email. It expires in 10 minutes.';
    button.textContent = 'Send another code';
    status('Code sent. Check your inbox and spam folder.');
    $('#reset-code').focus();
  } catch (error) { status(error.message); }
  finally { button.disabled = false; }
});
$('#reset-form').addEventListener('submit', async event => {
  event.preventDefault();
  const password = $('#new-password').value, confirmation = $('#confirm-password').value;
  if (password !== confirmation) return status('Passwords do not match.');
  const submit = $('#reset-form button[type="submit"]');
  submit.disabled = true;
  try {
    await api('reset-password','POST',{code:$('#reset-code').value.trim(),password,confirmation});
    resetView(false);
    status('Password reset. Log in with your new password.');
  } catch (error) { status(error.message); }
  finally { submit.disabled = false; }
});
async function save(publish) {
  if (busy) return;
  if (JSON.stringify(data).length > 4000000) return status('Save fewer new images at a time.');
  if (publish && !confirm('Publish these changes to the public portfolio?')) return;
  busy = true; $('#save').disabled = $('#publish').disabled = true;
  $('#editor').inert = true;
  try {
    const result = await api(publish ? 'publish' : 'draft','PUT',data);
    if (result.content) { data = result.content; render(); }
    dirty = false; status(publish ? 'Published. Your public portfolio is updated.' : 'Draft saved privately.');
  } catch (error) { status(error.message); }
  finally { busy = false; $('#editor').inert = false; $('#save').disabled = $('#publish').disabled = false; }
}
$('#save').addEventListener('click', () => save(false));
$('#publish').addEventListener('click', () => save(true));
$('#logout').addEventListener('click', async () => {
  if (dirty && !confirm('Log out and discard unsaved changes?')) return;
  try {
    await api('logout','POST',{}); dirty = false; location.reload();
  } catch (error) { status(error.message); }
});
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
api('session').then(async s => {
  $('#setup-note').hidden = s.configured;
  if (!s.configured) $('#login-form').hidden = true;
  recoveryAvailable = s.resetAvailable === true;
  if (s.authenticated) await openEditor();
}).catch(error => status(error.message));
