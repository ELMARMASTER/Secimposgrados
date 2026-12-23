// Movimiento de la página: textos, recorrido del programa, escenario de lugares y partículas.
(() => {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, en) => Array.from((en || document).querySelectorAll(sel));
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const limitar = (n, a, b) => Math.min(b, Math.max(a, n));

  // ---------- Textos: se parten en letras o palabras que entran una por una ----------
  // El texto completo queda para lectores de pantalla; las letras sueltas son solo visuales.
  function partir(el, porPalabra) {
    if (quieto) return;
    const entero = document.createElement('span');
    entero.className = 'sr';
    entero.textContent = el.textContent.replace(/\s+/g, ' ').trim();
    const vista = document.createElement('span');
    vista.setAttribute('aria-hidden', 'true');
    let i = 0;
    (function pasar(de, a) {
      de.childNodes.forEach((n) => {
        if (n.nodeType !== 3) {
          const c = n.cloneNode(false);
          a.append(c);
          if (c.classList.contains('firma')) { c.textContent = n.textContent; c.style.setProperty('--i', i); } else pasar(n, c);
          return;
        }
        n.textContent.split(/(\s+)/).forEach((t) => {
          if (!t) return;
          if (/^\s+$/.test(t)) { a.append(' '); return; }
          const pal = document.createElement('span');
          pal.className = 'pal';
          if (porPalabra) { pal.textContent = t; pal.style.setProperty('--i', i++); } else {
            [...t].forEach((x) => {
              const l = document.createElement('span');
              l.className = 'let';
              l.textContent = x;
              l.style.setProperty('--i', i++);
              pal.append(l);
            });
          }
          a.append(pal);
        });
      });
    })(el, vista);
    el.replaceChildren(entero, vista);
    el.classList.add(porPalabra ? 'en-palabras' : 'en-letras');
  }
  $$('h1#nombre, .titulo, .lugar h3').forEach((el) => partir(el));
  $$('.entrada').forEach((el) => partir(el, true));

  const vistas = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('visto'); vistas.unobserve(e.target); }
  }), { rootMargin: '0px 0px -12%' });
  $$('h1#nombre, .titulo, .entrada, .sube, .carril li, .riel__cierre').forEach((el) => vistas.observe(el));
  $$('.carril li').forEach((li, i) => li.style.setProperty('--i', i % 4));

  // ---------- Partículas ----------
  const COLORES = ['#FCBF00', '#E0246E', '#12A594', '#F6A000', '#FFFFFF'];
  const azar = (a, b) => a + Math.random() * (b - a);
  // d = cuánto tiempo pasó, en cuadros de 60 Hz: así se mueve igual en cualquier pantalla
  const TIPOS = {
    confeti: {
      n: 34,
      nace: (w, h, p) => ({ x: azar(0, w), y: p ? azar(-h, h) : azar(-60, -10), vx: azar(-.3, .3), vy: azar(.7, 1.9), g: azar(0, 6), vg: azar(-.07, .07), t: azar(5, 11), c: COLORES[Math.random() * 5 | 0], f: azar(0, 6) }),
      pinta: (c, p, t, d) => { p.x += (p.vx + Math.sin(t / 700 + p.f) * .5) * d; p.y += p.vy * d; p.g += p.vg * d; c.translate(p.x, p.y); c.rotate(p.g); c.scale(1, Math.cos(t / 260 + p.f)); c.fillStyle = p.c; c.fillRect(-p.t / 2, -p.t / 3, p.t, p.t * .66); }
    },
    brillos: {
      n: 30,
      nace: (w, h, p) => ({ x: azar(0, w), y: p ? azar(0, h) : h + 10, vy: azar(.25, .95), t: azar(1.4, 3.8), f: azar(0, 6) }),
      pinta: (c, p, t, d) => {
        p.y -= p.vy * d; p.x += Math.sin(t / 900 + p.f) * .3 * d;
        const b = .35 + .65 * Math.abs(Math.sin(t / 620 + p.f)), r = p.t * 3.4;
        c.translate(p.x, p.y); c.globalAlpha = b; c.fillStyle = '#FFE08A';
        c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(0, 0, r, 0); c.quadraticCurveTo(0, 0, 0, r); c.quadraticCurveTo(0, 0, -r, 0); c.quadraticCurveTo(0, 0, 0, -r); c.fill();
      }
    },
    polvo: {
      n: 44,
      nace: (w, h, p) => ({ x: azar(0, w), y: p ? azar(0, h) : -6, vy: azar(.1, .4), t: azar(.8, 2.4), f: azar(0, 6) }),
      pinta: (c, p, t, d) => { p.y += p.vy * d; p.x += Math.sin(t / 1500 + p.f) * .35 * d; c.globalAlpha = .2 + .5 * Math.abs(Math.sin(t / 1100 + p.f)); c.fillStyle = '#FFEFC0'; c.beginPath(); c.arc(p.x, p.y, p.t, 0, 7); c.fill(); }
    },
    aves: {
      n: 9,
      nace: (w, h, p) => ({ x: p ? azar(0, w) : -40, y: azar(h * .06, h * .42), vx: azar(.6, 1.4), t: azar(7, 15), f: azar(0, 6) }),
      fuera: (p, w) => p.x > w + 40,
      pinta: (c, p, t, d) => {
        p.x += p.vx * d; p.y += Math.sin(t / 1400 + p.f) * .22 * d;
        const a = Math.sin(t / 130 + p.f) * p.t * .55;
        c.translate(p.x, p.y); c.strokeStyle = 'rgba(8,10,40,.85)'; c.lineWidth = 2.2; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-p.t, -a); c.quadraticCurveTo(-p.t * .4, -a * .4 - 2, 0, 0); c.quadraticCurveTo(p.t * .4, -a * .4 - 2, p.t, -a); c.stroke();
      }
    },
    hojas: {
      n: 22,
      nace: (w, h, p) => ({ x: azar(-40, w), y: p ? azar(-h * .5, h) : -20, vy: azar(.6, 1.4), g: azar(0, 6), vg: azar(-.03, .03), t: azar(7, 15), c: ['#7FB23A', '#4E8B2C', '#C2B93B', '#E0A02C'][Math.random() * 4 | 0], f: azar(0, 6) }),
      pinta: (c, p, t, d) => { p.y += p.vy * d; p.x += (.35 + Math.sin(t / 800 + p.f) * .8) * d; p.g += p.vg * d; c.translate(p.x, p.y); c.rotate(p.g); c.scale(1, .55 + .45 * Math.cos(t / 500 + p.f)); c.fillStyle = p.c; c.beginPath(); c.moveTo(-p.t, 0); c.quadraticCurveTo(0, -p.t * .8, p.t, 0); c.quadraticCurveTo(0, p.t * .8, -p.t, 0); c.fill(); }
    },
    luces: {
      n: 24,
      nace: (w, h) => ({ x: azar(0, w), y: azar(h * .1, h), vy: azar(.05, .3), t: azar(10, 34), f: azar(0, 6) }),
      pinta: (c, p, t, d) => {
        p.y -= p.vy * d; c.globalAlpha = .1 + .3 * Math.abs(Math.sin(t / 1700 + p.f)); c.translate(p.x, p.y);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, p.t); g.addColorStop(0, '#FFD98A'); g.addColorStop(.35, 'rgba(255,170,60,.55)'); g.addColorStop(1, 'rgba(255,140,40,0)');
        c.fillStyle = g; c.fillRect(-p.t, -p.t, p.t * 2, p.t * 2);
      }
    },
    brisa: {
      n: 90,
      nace: (w, h, p) => ({ x: azar(w * .3, w), y: p ? azar(0, h) : azar(h * .2, h * .9), vx: azar(-1.5, -.2), vy: azar(-.5, .7), t: azar(.7, 2.6), v: azar(60, 220) }),
      fuera: (p, w, h) => p.v < 0 || p.y > h,
      pinta: (c, p, t, d) => { p.x += p.vx * d; p.y += p.vy * d; p.v -= d; c.globalAlpha = Math.min(.6, p.v / 120); c.fillStyle = '#EAFBFF'; c.beginPath(); c.arc(p.x, p.y, p.t, 0, 7); c.fill(); }
    },
    vapor: {
      n: 26,
      nace: (w, h, p) => ({ x: azar(w * .56, w * .98), y: p ? azar(h * .3, h * .68) : h * .68, vy: azar(.35, .9), t: azar(12, 26), f: azar(0, 6), v: p ? azar(0, 1) : 0 }),
      fuera: (p) => p.v >= 1,
      pinta: (c, p, t, d) => {
        p.v += .0045 * d; p.y -= p.vy * d; p.x += Math.sin(t / 900 + p.f) * .5 * d;
        const r = p.t * (1 + p.v * 1.8); c.globalAlpha = .2 * Math.sin(Math.min(1, p.v) * Math.PI); c.translate(p.x, p.y);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2);
      }
    },
    luciernagas: {
      n: 30,
      nace: (w, h) => ({ x: azar(0, w), y: azar(h * .25, h), t: azar(5, 11), f: azar(0, 6), s: azar(.4, 1) }),
      pinta: (c, p, t, d) => {
        p.x += Math.sin(t / 1300 * p.s + p.f) * .6 * d; p.y += Math.cos(t / 1700 * p.s + p.f * 2) * .45 * d;
        c.globalAlpha = Math.max(0, Math.sin(t / 900 * p.s + p.f)); c.translate(p.x, p.y);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, p.t); g.addColorStop(0, '#FDFFC9'); g.addColorStop(.25, 'rgba(222,255,110,.8)'); g.addColorStop(1, 'rgba(180,240,80,0)');
        c.fillStyle = g; c.fillRect(-p.t, -p.t, p.t * 2, p.t * 2);
      }
    }
  };
  function crearAire(lienzo) {
    const c = lienzo.getContext('2d');
    let piezas = [], tipo = null, cuadro = 0, antes = 0, w = 0, h = 0, esc = 1;
    const medir = () => {
      esc = Math.min(1.5, devicePixelRatio || 1);
      w = lienzo.clientWidth; h = lienzo.clientHeight;
      lienzo.width = w * esc; lienzo.height = h * esc;
    };
    const pintar = (t) => {
      cuadro = requestAnimationFrame(pintar);
      const T = TIPOS[tipo], d = antes ? Math.min(3, (t - antes) / 16.7) : 1;
      antes = t;
      c.setTransform(esc, 0, 0, esc, 0, 0);
      c.clearRect(0, 0, w, h);
      piezas.forEach((p, i) => {
        c.save();
        T.pinta(c, p, t, d);
        c.restore();
        if (T.fuera ? T.fuera(p, w, h) : p.y > h + 30 || p.y < -h - 40) piezas[i] = T.nace(w, h, false);
      });
    };
    return {
      iniciar(t) {
        if (quieto) return;
        if (cuadro && t === tipo) return;
        this.parar();
        medir();
        tipo = t;
        antes = 0;
        const n = Math.round(TIPOS[t].n * limitar(w / 700, .7, 1.6));
        piezas = Array.from({ length: n }, () => TIPOS[t].nace(w, h, true));
        cuadro = requestAnimationFrame(pintar);
      },
      parar() { cancelAnimationFrame(cuadro); cuadro = 0; if (w) c.clearRect(0, 0, w, h); },
      medir() { if (cuadro) medir(); }
    };
  }

  // ---------- Recorrido del programa ----------
  const recorrido = $('recorrido'), riel = $('riel'), lista = $('escenas'), sendero = $('sendero'), garra = $('garra-camina');
  const escenas = $$('.escena');
  const aires = escenas.map((e) => crearAire(e.querySelector('canvas')));
  const anclado = matchMedia('(min-width: 1000px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)');
  const PASOS = innerWidth < 700 ? 14 : 30;
  const huellas = Array.from({ length: PASOS }, (_, i) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#huella');
    s.append(u);
    s.style.left = (i / PASOS * 100) + '%';
    s.style.top = (i % 2 ? 0 : 15) + 'px';
    s.style.setProperty('--giro', (i % 2 ? 78 : 98) + 'deg');
    $('huellas').append(s);
    return s;
  });
  let viaje = 0, meta = 0, va = 0, rodando = 0, previo = 0, activa = -1, aLaVista = false;

  function medirRecorrido() {
    recorrido.classList.toggle('es-anclado', anclado.matches);
    if (anclado.matches) {
      viaje = Math.max(0, riel.scrollWidth - innerWidth);
      recorrido.style.height = innerHeight + viaje + 'px';
    } else {
      viaje = 0;
      recorrido.style.height = riel.style.transform = '';
    }
    aires.forEach((a) => a.medir());
    leerMeta();
  }
  function leerMeta() {
    if (anclado.matches) meta = viaje ? limitar(-recorrido.getBoundingClientRect().top / viaje, 0, 1) : 0;
    else { const d = lista.scrollWidth - lista.clientWidth; meta = d > 4 ? limitar(lista.scrollLeft / d, 0, 1) : 1; }
    if (!rodando) rodando = requestAnimationFrame(rodar);
  }
  function rodar(t) {
    const d = previo ? Math.min(3, (t - previo) / 16.7) : 1;
    const falta = meta - va;
    va = quieto || Math.abs(falta) < .0004 ? meta : va + falta * (1 - Math.pow(.84, d));
    if (anclado.matches) riel.style.transform = 'translate3d(' + (-va * viaje).toFixed(1) + 'px,0,0)';
    const ancho = sendero.clientWidth, x = va * (ancho - garra.offsetWidth);
    const paso = va * Math.PI * PASOS / 2;
    garra.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + (quieto ? 0 : -Math.abs(Math.sin(paso)) * 8).toFixed(1) + 'px,0) rotate(' + (quieto ? 0 : Math.sin(paso) * 2).toFixed(2) + 'deg) scaleX(' + (falta < -.002 ? -1 : 1) + ')';
    const pies = (x + garra.offsetWidth * .4) / (ancho || 1);
    huellas.forEach((h, i) => h.classList.toggle('se-ve', i / PASOS < pies - .02));
    elegirEscena();
    rodando = va === meta ? 0 : requestAnimationFrame(rodar);
    previo = rodando ? t : 0;
  }
  function elegirEscena() {
    const centro = anclado.matches ? innerWidth * .5 : lista.getBoundingClientRect().left + lista.clientWidth * .5;
    let mejor = -1, dist = Infinity;
    escenas.forEach((e, i) => {
      const r = e.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - centro);
      if (d < dist && r.right > 0 && r.left < innerWidth) { dist = d; mejor = i; }
    });
    const nueva = aLaVista ? mejor : -1;
    if (nueva === activa) return;
    if (activa >= 0) { escenas[activa].classList.remove('es-activa'); aires[activa].parar(); }
    activa = nueva;
    if (activa >= 0) escenas.forEach((e, i) => { if (i !== activa) abrir(e, false); });
    if (activa >= 0) { escenas[activa].classList.add('es-activa'); aires[activa].iniciar(escenas[activa].dataset.ambiente); }
  }
  new IntersectionObserver(([e]) => { aLaVista = e.isIntersecting; leerMeta(); if (!aLaVista) elegirEscena(); }, { rootMargin: '-25% 0px -25%' }).observe(recorrido);
  lista.addEventListener('scroll', leerMeta, { passive: true });
  anclado.addEventListener('change', medirRecorrido);
  // Si se llega con el teclado al botón del final, el recorrido avanza hasta él
  $$('.riel__fin a').forEach((a) => a.addEventListener('focus', () => {
    if (anclado.matches && a.matches(':focus-visible')) scrollTo({ top: scrollY + recorrido.getBoundingClientRect().top + viaje, behavior: 'instant' });
  }));
  // Cada momento se despliega con su detalle; solo uno a la vez
  function abrir(e, si) {
    const b = e.querySelector('h3 button');
    if ((b.getAttribute('aria-expanded') === 'true') === si) return;
    b.setAttribute('aria-expanded', String(si));
    e.classList.toggle('es-abierta', si);
    e.querySelector('.escena__detalle').inert = !si;
  }
  function centrar(e) {
    if (!anclado.matches) { lista.scrollTo({ left: e.offsetLeft - (lista.clientWidth - e.offsetWidth) / 2, behavior: quieto ? 'auto' : 'smooth' }); return; }
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2 + va * viaje - innerWidth / 2;
    scrollTo({ top: scrollY + recorrido.getBoundingClientRect().top + limitar(x, 0, viaje), behavior: quieto ? 'auto' : 'smooth' });
  }
  escenas.forEach((e, i) => {
    const b = e.querySelector('h3 button');
    e.querySelector('.escena__detalle').inert = true;
    b.addEventListener('click', () => {
      const si = b.getAttribute('aria-expanded') !== 'true';
      escenas.forEach((x) => abrir(x, x === e && si));
      if (si && i !== activa) centrar(e);
    });
    // Con el teclado, el recorrido avanza hasta el momento enfocado
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) centrar(e); });
  });

  // Profundidad: el fondo y los personajes se mueven distinto con el cursor
  if (!quieto && matchMedia('(hover: hover)').matches) {
    escenas.forEach((e) => {
      e.addEventListener('pointermove', (ev) => {
        const r = e.getBoundingClientRect();
        e.style.setProperty('--mx', ((ev.clientX - r.left) / r.width - .5).toFixed(3));
        e.style.setProperty('--my', ((ev.clientY - r.top) / r.height - .5).toFixed(3));
      });
      e.addEventListener('pointerleave', () => { e.style.setProperty('--mx', 0); e.style.setProperty('--my', 0); });
    });
    $$('.carril li').forEach((li) => {
      const f = li.querySelector('.carril__foto');
      li.addEventListener('pointermove', (ev) => {
        const r = f.getBoundingClientRect();
        f.style.setProperty('--rx', (limitar((ev.clientY - r.top) / r.height - .5, -.5, .5) * -9).toFixed(2) + 'deg');
        f.style.setProperty('--ry', (limitar((ev.clientX - r.left) / r.width - .5, -.5, .5) * 11).toFixed(2) + 'deg');
      });
      li.addEventListener('pointerleave', () => { f.style.setProperty('--rx', '0deg'); f.style.setProperty('--ry', '0deg'); });
    });
  }

  // ---------- Banda de texto que corre con el scroll ----------
  const banda = $('banda'), frase = banda.firstElementChild;
  function correrBanda() {
    const r = banda.getBoundingClientRect();
    if (quieto || r.bottom < 0 || r.top > innerHeight) return;
    const p = 1 - (r.top + r.height) / (innerHeight + r.height);
    frase.style.transform = 'translate3d(' + (-p * Math.max(0, frase.scrollWidth - innerWidth)).toFixed(1) + 'px,0,0)';
  }

  // ---------- Escenario de lugares: la tarjeta elegida crece hasta llenar la pantalla ----------
  const escenario = $('escenario'), lugares = $$('.lugar'), botones = $$('#mazo button'), fotos = $$('.escenario__foto');
  const caja = $('escenario-fotos'), pausa = $('escenario-pausa'), aire = crearAire($('escenario-aire'));
  let lugar = 0, turno = 0, enEscena = false;
  function mostrar(i, conDedo) {
    if (i === lugar) return;
    const sale = fotos[lugar], entra = fotos[i], mio = ++turno;
    const b = botones[i].getBoundingClientRect(), c = caja.getBoundingClientRect();
    lugares.forEach((l, n) => l.classList.toggle('es-activo', n === i));
    botones.forEach((x, n) => x.setAttribute('aria-pressed', String(n === i)));
    lugar = i;
    fotos.forEach((f) => { f.classList.remove('es-entrante'); if (f !== sale && f !== entra) f.classList.remove('es-activo'); });
    entra.classList.add('es-activo', 'es-entrante');
    const listo = () => { if (mio === turno) { sale.classList.remove('es-activo'); entra.classList.remove('es-entrante'); } };
    if (quieto || !entra.animate) listo();
    else {
      // Si la tarjeta queda debajo de la foto (celular), la foto nace desde su orilla inferior
      const dentro = [Math.min(b.top - c.top, c.height), c.right - b.right, c.bottom - b.bottom, b.left - c.left].map((v) => Math.max(0, v).toFixed(0) + 'px').join(' ');
      entra.animate([{ clipPath: 'inset(' + dentro + ' round 14px)' }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 950, easing: 'cubic-bezier(.7, 0, .2, 1)' }).finished.then(listo, listo);
    }
    if (enEscena) aire.iniciar(lugares[i].dataset.ambiente);
    const m = $('mazo');
    if (m.scrollWidth > m.clientWidth + 4) m.scrollTo({ left: botones[i].offsetLeft - (m.clientWidth - botones[i].offsetWidth) / 2, behavior: quieto ? 'auto' : 'smooth' });
    if (conDedo) pausar(true);
  }
  function pausar(si) {
    escenario.classList.toggle('en-pausa', si);
    pausa.setAttribute('aria-pressed', String(si));
  }
  botones.forEach((b, i) => {
    b.addEventListener('click', () => mostrar(i, true));
    // La barrita de avance marca el ritmo: al llenarse pasa al siguiente lugar
    b.querySelector('.mazo__avance').addEventListener('animationend', () => { if (i === lugar) mostrar((i + 1) % lugares.length); });
  });
  pausa.addEventListener('click', () => pausar(!escenario.classList.contains('en-pausa')));
  pausa.hidden = quieto;
  new IntersectionObserver(([e]) => {
    enEscena = e.isIntersecting;
    escenario.classList.toggle('en-escena', enEscena);
    if (enEscena) aire.iniciar(lugares[lugar].dataset.ambiente); else aire.parar();
  }, { threshold: .35 }).observe(escenario);

  // ---------- Garra cambia de postura ----------
  // Cada tanto da un brinquito y pasa a la siguiente foto. Solo se mueve la que está a la vista (ver .es-pose en styles.css).
  function turnar(garra, orden, cada) {
    const poses = $$('.garra__pose', garra).map((el) => ({ el, nombre: el.dataset.figura }));
    let i = 0, reloj = 0, aLaVista = false;
    function posar(nombre) {
      clearTimeout(reloj);
      const cambia = garra.dataset.pose !== nombre;
      garra.dataset.pose = nombre;
      poses.forEach((p) => p.el.classList.toggle('es-pose', p.nombre === nombre));
      if (cambia && garra.animate && !quieto) garra.animate([{ translate: '0 0' }, { translate: '0 -14px', offset: .45 }, { translate: '0 0' }], { duration: 620, easing: 'ease-in-out' });
      if (aLaVista && !quieto && orden.length > 1) reloj = setTimeout(() => { i = (i + 1) % orden.length; posar(orden[i]); }, cada);
    }
    posar(orden[0]);
    new IntersectionObserver(([e]) => { aLaVista = e.isIntersecting; posar(garra.dataset.pose); }, { threshold: .15 }).observe(garra);
    return { posar: (nombre) => { i = Math.max(0, orden.indexOf(nombre)); if (aLaVista) posar(nombre); } };
  }
  if ($$('.garra__pose', $('portada-garra')).length) turnar($('portada-garra'), ['festeja', 'diploma'], 8800);
  const dudas = turnar($('garra-dudas'), ['diploma', 'festeja', 'birrete', 'carpeta'], 5600);
  // Al abrir una pregunta, Garra te mira
  $$('.dudas details').forEach((d) => d.addEventListener('toggle', () => { if (d.open) dudas.posar('birrete'); }));

  // ---------- Video del recinto: se reproduce solo, sin sonido y en bucle, mientras está a la vista ----------
  function ponerVideo(origen) {
    const marco = $('sede-video');
    marco.hidden = false;
    const yt = origen.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
    if (yt) {
      new IntersectionObserver(([e], o) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        const f = document.createElement('iframe');
        f.src = 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?rel=0&playsinline=1&mute=1&loop=1&playlist=' + yt[1] + (quieto ? '' : '&autoplay=1');
        f.title = 'Video del recinto';
        f.allow = 'autoplay; encrypted-media; picture-in-picture';
        f.allowFullscreen = true;
        marco.append(f);
      }, { threshold: .2 }).observe(marco);
      return;
    }
    const v = document.createElement('video');
    Object.assign(v, { src: origen, muted: true, loop: true, playsInline: true, preload: 'metadata', controls: quieto });
    v.setAttribute('aria-label', 'Video del recinto, sin sonido');
    marco.append(v);
    if (quieto) return;
    const b = document.createElement('button');
    let enPausa = false;
    b.type = 'button';
    b.className = 'sede__pausa';
    b.textContent = 'Pausar video';
    b.addEventListener('click', () => {
      enPausa = !enPausa;
      b.textContent = enPausa ? 'Reproducir video' : 'Pausar video';
      if (enPausa) v.pause(); else v.play();
    });
    marco.append(b);
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !enPausa) v.play().catch(() => {}); else v.pause(); }, { threshold: .35 }).observe(marco);
  }
  if (window.SECIM.videoRecinto) ponerVideo(window.SECIM.videoRecinto);

  let pendiente = false;
  addEventListener('scroll', () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; leerMeta(); correrBanda(); });
  }, { passive: true });
  let espera = 0;
  addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { medirRecorrido(); aire.medir(); correrBanda(); }, 120); });
  addEventListener('load', medirRecorrido);
  document.fonts.ready.then(medirRecorrido);
  medirRecorrido();
})();
