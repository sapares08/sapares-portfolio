const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const svgNS = 'http://www.w3.org/2000/svg';

function drawNetwork() {
  const points = Array.from({length: 17}, (_, i) => {
    const angle = i * 2.39996;
    const radius = 112 + (i * 47 % 140);
    return [300 + Math.cos(angle) * radius, 300 + Math.sin(angle) * radius];
  });
  const lines = $('#network-lines'), nodes = $('#network-nodes');
  points.forEach(([x,y], i) => {
    const [u,v] = points[(i + 5) % points.length];
    const line = document.createElementNS(svgNS, 'path');
    line.setAttribute('d', 'M ' + x + ' ' + y + ' L ' + u + ' ' + v);
    lines.append(line);
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('r', i % 3 ? 2.5 : 4);
    nodes.append(dot);
  });
}

function portrait(profile) {
  const target = $('#portrait');
  if (!profile.showPhoto || !profile.photo) return;
  const image = document.createElement('img');
  const originals = ['/assets/portrait-cutout.webp','/assets/portrait-editorial.jpg','/assets/portrait-clean.webp','/assets/portrait-upload.png'];
  const original = originals.includes(profile.photo);
  image.className = original ? 'clean-photo' : 'custom-photo';
  image.alt = '';
  image.src = original ? '/assets/portrait-upload.png' : profile.photo;
  target.append(image);
}

function heading(number, label, title) {
  return '<p class="section-label">' + esc(number + ' / ' + label) + '</p><h2>' + esc(title) + '</h2>';
}
function link(url, label) {
  return /^https?:\/\//i.test(url || '') ? '<a class="text-link" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + ' ↗</a>' : '';
}
function showSection(id, html) {
  const section = $('#' + id);
  section.hidden = !html;
  section.innerHTML = html;
  document.querySelectorAll('nav a[href="#' + id + '"]').forEach(a => { a.hidden = !html; });
}
function render(data) {
  const p = data.profile;
  document.title = p.name + ' | Software Developer';
  $('#brand-name').textContent = p.name.toUpperCase();
  $('.brand').setAttribute('aria-label', p.name + ' home');
  $('#footer-name').textContent = p.name;
  $('#role').textContent = p.role;
  $('#hero-name').innerHTML = esc(p.name.replace(/\.$/, '')) + '<span class="accent">.</span>';
  const split = p.tagline.indexOf('. ');
  $('#tagline').innerHTML = split >= 0
    ? esc(p.tagline.slice(0, split + 1)) + '<br><span>' + esc(p.tagline.slice(split + 2)) + '</span>'
    : esc(p.tagline);
  portrait(p);
  showSection('about', data.about.headline || data.about.body
    ? heading('02','About',data.about.headline || 'About ' + p.name) + '<p>' + esc(data.about.body).replace(/\n/g,'<br>') + '</p>' : '');
  if ($('#about').hidden) {
    const secondary = $('.hero-actions .secondary');
    secondary.href = '#skills'; secondary.textContent = 'My skills ↓';
    $('.hero-bottom a').href = '#skills';
  }
  showSection('skills', data.skills.length ? heading('03','Skills','Technology map') +
    '<div class="skill-list">' + data.skills.map(s => '<article class="skill-item"><span class="meta">' + esc(s.category) +
    '</span><h3>' + esc(s.name) + '</h3><span class="tag">' + esc(s.level) + '</span>' +
    (s.detail ? '<p>' + esc(s.detail) + '</p>' : '') + '</article>').join('') + '</div>' : '');
  const projects = [...data.projects].sort((a,b) => Number(b.featured) - Number(a.featured));
  showSection('projects', projects.length ? heading('04','Projects','Selected builds') +
    projects.map(item => '<article class="project"><div class="project-visual">' +
      (item.logo ? '<img src="' + esc(item.logo) + '" alt="' + esc(item.name) + ' logo" loading="lazy">' :
      '<span class="brand-mark" aria-hidden="true">S</span>') + '</div><div class="project-copy">' +
      (item.featured ? '<span class="meta">FEATURED PROJECT</span>' : '<span class="meta">PROJECT</span>') +
      '<h3>' + esc(item.name) + '</h3><p>' + esc(item.description) + '</p><div class="tags">' +
      item.technologies.map(t => '<span class="tag">' + esc(t) + '</span>').join('') +
      '</div><div class="project-links">' + link(item.link,'Repository') + link(item.demo,'Live demo') + '</div></div></article>').join('') : '');
  showSection('experiments', data.experiments.length ? heading('05','Experiments','The lab') +
    data.experiments.map(x => '<article class="entry"><span class="meta">' + esc(x.status) + '</span><h3>' + esc(x.name) +
      '</h3><p>' + esc(x.description) + '</p>' + link(x.link,'Explore') + '</article>').join('') : '');
  showSection('journey', data.journey.length ? heading('06','Journey','My journey') +
    data.journey.map(x => '<article class="entry"><span class="meta">' + esc(x.date) + '</span><h3>' + esc(x.title) +
      '</h3><p>' + esc(x.description) + '</p></article>').join('') : '');
  showSection('contact', heading('07','Contact','Let’s build something.') +
    '<div class="contact-links">' + link(p.github,'GitHub') + link(p.linkedin,'LinkedIn') +
    (p.email ? '<a class="text-link" href="mailto:' + esc(encodeURIComponent(p.email)) + '">Email ↗</a>' : '') + '</div>');
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
      });
    }, { threshold: .08 });
    document.querySelectorAll('.section:not([hidden])').forEach(section => {
      section.classList.add('reveal'); observer.observe(section);
    });
  }
}
drawNetwork();
$('#year').textContent = new Date().getFullYear();
const menu = $('.menu-button'), nav = $('#navigation');
menu.addEventListener('click', () => {
  const open = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', String(open));
});
nav.addEventListener('click', event => {
  if (event.target.closest('a')) { nav.classList.remove('open'); menu.setAttribute('aria-expanded','false'); }
});
const hero = $('.hero'), art = $('.art-parallax');
if (matchMedia('(pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  hero.addEventListener('pointermove', event => {
    const rect = hero.getBoundingClientRect();
    art.style.setProperty('--px', ((event.clientX - rect.left) / rect.width - .5) * 16 + 'px');
    art.style.setProperty('--py', ((event.clientY - rect.top) / rect.height - .5) * 12 + 'px');
  });
  hero.addEventListener('pointerleave', () => { art.style.setProperty('--px','0px'); art.style.setProperty('--py','0px'); });
}
fetch('/api/content').then(r => { if (!r.ok) throw Error(); return r.json(); }).then(render)
  .catch(() => { $('#load-error').hidden = false; });
