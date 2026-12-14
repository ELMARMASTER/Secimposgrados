// Cámara desechable y álbum de la clausura. Los datos del evento están en config.js.
(function () {
  'use strict';

  const C = window.SECIM;
  const { sb, rpc, store, INICIO } = window.SECIM_BASE;
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const params = new URLSearchParams(location.search);

  // ---------- Fotos: cámara desechable de la clausura ----------
  // Local: fotos guardadas en el celular (IndexedDB). Sin base de datos es el álbum de prueba;
  // con base de datos sirve de cola: si falla la señal, la foto espera aquí y se sube después.
  const Local = (() => {
    const DB = 'secim-fotos', STORE = 'fotos';
    const open = () => new Promise((ok, fail) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((ok, fail) => {
        const t = db.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
        t.oncomplete = () => ok(r && r.result);
        t.onerror = () => fail(t.error);
      });
    };
    return {
      async contar() { return (await tx('readonly', (s) => s.count())) || 0; },
      async todos() { return ((await tx('readonly', (s) => s.getAll())) || []).sort((a, b) => a.fecha - b.fecha); },
      // Devuelve [{ id, url, thumb, nombre, fecha }] en el orden en que se tomaron
      async listar() {
        return (await this.todos()).map((f) => ({
          id: f.id, url: URL.createObjectURL(f.blob), thumb: URL.createObjectURL(f.thumb || f.blob), nombre: f.nombre, fecha: f.fecha
        }));
      },
      // foto = { blob, thumb, nombre, fecha? }
      async subir(foto) {
        const rec = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), fecha: Date.now(), ...foto };
        await tx('readwrite', (s) => s.put(rec));
        return rec;
      },
      async borrar(id) { await tx('readwrite', (s) => s.delete(id)); }
    };
  })();

  // Filtro de contenido: revisa cada foto en el celular antes de subirla y bloquea desnudos.
  // Usa NSFWJS (modelo MobileNetV2, ~5 MB la primera vez; luego queda en caché).
  const BLOQUEADA = new Error('foto bloqueada por el filtro');
  const Filtro = (() => {
    const LIB = 'https://cdn.jsdelivr.net/npm/nsfwjs@4.4.0/dist/browser/nsfwjs.min.js';
    const MODELO = 'https://cdn.jsdelivr.net/gh/infinitered/nsfwjs@v4.4.0/models/mobilenet_v2/';
    let cargando = null;
    const script = (src) => new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = src; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => { s.remove(); fail(new Error('No se pudo cargar el filtro')); };
      document.head.appendChild(s);
    });
    function cargar() {
      if (!cargando) {
        cargando = (window.nsfwjs ? Promise.resolve() : script(LIB))
          .then(() => window.nsfwjs.load(MODELO, { size: 224 }))
          .catch((e) => { cargando = null; throw e; }); // si falla, se reintenta la próxima vez
      }
      return cargando;
    }
    return {
      cargar,
      // true si la foto parece contenido sexual explícito. fuente: canvas o Blob
      async inapropiada(fuente) {
        const modelo = await cargar();
        const img = fuente instanceof Blob ? await createImageBitmap(fuente) : fuente;
        const p = Object.fromEntries((await modelo.classify(img)).map((x) => [x.className, x.probability]));
        return p.Porn >= 0.5 || p.Hentai >= 0.5 || p.Porn + p.Hentai >= 0.6;
      }
    };
  })();

  // Fotos en Supabase: archivo grande + miniatura en el almacenamiento «fotos» y una fila en la tabla fotos
  const publica = (p) => sb.storage.from('fotos').getPublicUrl(p).data.publicUrl;
  async function subirRemota(foto) {
    // Si no se pudo revisar al tomarla (sin señal para cargar el filtro), se revisa aquí; si falla, se queda en la cola
    if (!foto.revisada && await Filtro.inapropiada(foto.thumb || foto.blob)) throw BLOQUEADA;
    const id = crypto.randomUUID();
    const archivo = id + '.jpg', miniatura = id + '_m.jpg';
    const bucket = sb.storage.from('fotos');
    for (const [path, blob] of [[archivo, foto.blob], [miniatura, foto.thumb || foto.blob]]) {
      const { error } = await bucket.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw error;
    }
    const { error } = await sb.from('fotos').insert({
      autor: (foto.nombre || 'Invitado').slice(0, 40), archivo, miniatura, tomada_en: new Date(foto.fecha || Date.now()).toISOString()
    });
    if (error) throw error;
  }

  // Sube las fotos que se quedaron en el celular por falta de señal
  let vaciando = false;
  async function vaciarCola() {
    if (!sb || vaciando) return;
    vaciando = true;
    try {
      for (const rec of await Local.todos()) {
        try { await subirRemota(rec); await Local.borrar(rec.id); }
        catch (e) { if (e === BLOQUEADA) await Local.borrar(rec.id); else break; }
      }
    } catch (e) { /* sin almacenamiento */ }
    vaciando = false;
  }

  const FotosAPI = sb ? {
    async contar() { return (await rpc('estado_evento')).fotos + await Local.contar().catch(() => 0); },
    async listar() {
      let rows = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('fotos').select('id,autor,archivo,miniatura,tomada_en').order('tomada_en').range(from, from + 999);
        if (error) throw error;
        rows = rows.concat(data);
        if (data.length < 1000) break;
      }
      return rows.map((r) => ({ id: r.id, url: publica(r.archivo), thumb: publica(r.miniatura), nombre: r.autor, fecha: Date.parse(r.tomada_en) }));
    },
    async subir(foto) {
      foto = { fecha: Date.now(), ...foto };
      try { await subirRemota(foto); } catch (e) { if (e === BLOQUEADA) throw e; await Local.subir(foto); }
    }
  } : Local;

  // El álbum se revela cuando termina la ceremonia (con base de datos, a la hora de ajustes.revelar_en).
  // Para ver cómo se verá antes, abre la página con ?revelar (con base de datos solo muestra fotos ya reveladas).
  let REVEAL_AT = INICIO + C.duracionHoras * 3600 * 1000;
  const revelado = () => Date.now() >= REVEAL_AT || params.has('revelar');
  const ROLLO = 10; // fotos por invitado, como un rollo de cámara desechable
  let usadas = Number(store.get('secim-rollo-usadas', 0)) || 0;
  const restantes = () => Math.max(0, ROLLO - usadas);

  const camName = $('cam-name');
  camName.value = store.get('secim-fotos-nombre', '');
  camName.addEventListener('input', () => store.set('secim-fotos-nombre', camName.value.trim()));
  const autor = () => camName.value.trim() || 'Invitado';

  // Horario de la cámara. Con base de datos lo manda estado_evento y es el servidor quien lo hace cumplir;
  // aquí solo se avisa. Para probarla antes del evento en la computadora, abre la página con ?camara.
  let CAM_DESDE = Date.parse('2027-05-16T08:00:00-06:00');
  let CAM_HASTA = Date.parse('2027-05-16T14:00:00-06:00');
  let camLlena = false;
  function camaraCerrada() {
    if (C.local && params.has('camara')) return '';
    const t = Date.now();
    if (t < CAM_DESDE) return 'antes';
    if (t > CAM_HASTA) return 'despues';
    return camLlena ? 'lleno' : '';
  }
  const abre = () => 'Se abre el 16 de mayo a las ' + new Date(CAM_DESDE).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: false, timeZone: 'America/Mexico_City' }).replace(/^0/, '') + '\u00a0h';
  const CERRADA = { antes: abre, despues: () => 'La cámara ya cerró', lleno: () => 'El álbum ya está lleno' };

  function renderRollo() {
    const r = restantes();
    const cerrada = camaraCerrada();
    $('roll-left').textContent = r;
    $('roll-left-art').textContent = r;
    $('cam-left').textContent = r;
    $('cam-taken').textContent = usadas;
    $('cam-shutter').disabled = r === 0 || !!cerrada;
    $('cam-form').hidden = !!cerrada;
    $('cam-aviso').hidden = !cerrada;
    if (cerrada) $('cam-aviso-texto').textContent = CERRADA[cerrada]();
    $('cam-open').disabled = r === 0;
    $('cam-open-text').textContent = r === 0 ? 'Rollo terminado' : (usadas ? 'Seguir tomando fotos' : 'Abrir cámara');
  }

  // Copia el cuadro a un canvas de máximo 1600 px (al instante) y luego lo convierte a JPEG
  function capturar(source, w, h, mirror, max) {
    const scale = Math.min(1, (max || 1600) / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const g = c.getContext('2d');
    if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(source, 0, 0, c.width, c.height);
    return c;
  }
  const aJpeg = (c, q) => new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('No se pudo procesar'))), 'image/jpeg', q || 0.85));
  // Miniatura ligera para la cuadrícula del álbum
  const miniatura = (c) => capturar(c, c.width, c.height, false, 480);

  // Descuenta la foto del rollo en cuanto se toma y la guarda en segundo plano
  async function guardar(canvas) {
    usadas++;
    store.set('secim-rollo-usadas', String(usadas));
    renderRollo();
    try {
      const mini = miniatura(canvas);
      // Revisión inmediata; si el filtro no carga (sin señal), la foto se revisa antes de salir de la cola
      let revisada = false;
      try {
        if (await Filtro.inapropiada(mini)) throw BLOQUEADA;
        revisada = true;
      } catch (e) {
        if (e === BLOQUEADA) throw e;
        if (!sb) throw e; // modo de prueba sin cola: no se guarda sin revisar
      }
      await FotosAPI.subir({ blob: await aJpeg(canvas), thumb: await aJpeg(mini, 0.8), nombre: autor(), revisada });
      renderAlbum();
    } catch (err) {
      usadas--;
      store.set('secim-rollo-usadas', String(usadas));
      renderRollo();
      throw err;
    }
  }

  // Cámara en pantalla completa
  const camera = $('camera');
  const video = $('cam-video');
  const camMsg = $('cam-msg');
  let stream = null;
  let facing = 'environment';

  function apagar() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }

  async function encender() {
    apagar();
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    video.srcObject = stream;
    video.classList.toggle('is-mirror', facing === 'user');
    await video.play().catch(() => {});
  }

  // Carga el filtro con anticipación, mientras la persona escribe su nombre o abre la cámara
  camName.addEventListener('focus', () => Filtro.cargar().catch(() => {}), { once: true });

  $('cam-open').addEventListener('click', async () => {
    $('cam-status').textContent = '';
    Filtro.cargar().catch(() => {});
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { $('cam-fallback').click(); return; }
    camMsg.textContent = '';
    camera.showModal();
    try { await encender(); }
    catch (err) {
      camera.close();
      $('cam-status').textContent = 'No pudimos abrir la cámara aquí. Te abrimos la cámara de tu celular.';
      $('cam-fallback').click();
    }
  });

  // Si el navegador no deja usar la cámara en la página, se usa la cámara del celular
  $('cam-fallback').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || restantes() === 0 || camaraCerrada()) return;
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      await guardar(capturar(bmp, bmp.width, bmp.height, false));
      $('cam-status').textContent = '¡Foto guardada! Se verá cuando se revele el álbum.';
    } catch (err) {
      $('cam-status').textContent = err === BLOQUEADA
        ? 'Esa foto no se puede subir al álbum.'
        : 'No pudimos guardar esa foto. Intenta de nuevo.';
    }
  });

  $('cam-shutter').addEventListener('click', async () => {
    if (!stream || !video.videoWidth || restantes() === 0) return;
    const shot = capturar(video, video.videoWidth, video.videoHeight, facing === 'user');
    const flash = $('cam-flash');
    flash.classList.remove('is-on'); void flash.offsetWidth; flash.classList.add('is-on');
    if (navigator.vibrate) navigator.vibrate(30);
    const last = $('cam-last');
    last.classList.remove('is-new'); void last.offsetWidth; last.classList.add('is-new');
    const pending = guardar(shot);
    camMsg.textContent = restantes() === 0 ? '¡Rollo terminado! Gracias por tus fotos.' : '';
    try { await pending; } catch (err) {
      camMsg.textContent = err === BLOQUEADA
        ? 'Esa foto no se puede subir al álbum. No se descontó de tu rollo.'
        : 'No se pudo guardar una foto. Intenta otra vez.';
    }
  });

  $('cam-flip').addEventListener('click', async () => {
    facing = facing === 'environment' ? 'user' : 'environment';
    try { await encender(); } catch (err) { camMsg.textContent = 'Este celular no tiene otra cámara.'; }
  });
  $('cam-close').addEventListener('click', () => { apagar(); camera.close(); });
  camera.addEventListener('close', apagar);

  // Álbum: bloqueado hasta el final del evento, luego cuadrícula con visor
  const viewer = $('viewer');
  let fotos = [];
  let viewIndex = 0;
  const hora = (t) => new Date(t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });

  function showFoto(i) {
    viewIndex = (i + fotos.length) % fotos.length;
    const f = fotos[viewIndex];
    $('viewer-img').src = f.url;
    $('viewer-img').alt = 'Foto de ' + f.nombre;
    const cap = $('viewer-cap');
    cap.innerHTML = '';
    const who = document.createElement('strong');
    who.textContent = f.nombre;
    cap.append(who, ' · ' + hora(f.fecha) + ' h');
    $('viewer-prev').hidden = $('viewer-next').hidden = fotos.length < 2;
  }

  function tickReveal() {
    const s = Math.max(0, Math.floor((REVEAL_AT - Date.now()) / 1000));
    document.querySelector('[data-rv="d"]').textContent = String(Math.floor(s / 86400));
    document.querySelector('[data-rv="h"]').textContent = pad(Math.floor((s % 86400) / 3600));
    document.querySelector('[data-rv="m"]').textContent = pad(Math.floor((s % 3600) / 60));
    if (s === 0 && !$('album-locked').hidden) renderAlbum();
  }

  async function renderAlbum() {
    const abierto = revelado();
    $('album-locked').hidden = abierto;
    $('album-open').hidden = !abierto;
    if (!abierto) {
      try {
        const n = await FotosAPI.contar();
        $('album-count').textContent = String(n);
        $('album-cuantas').hidden = n === 0;
      } catch (e) { /* sin almacenamiento */ }
      tickReveal();
      return;
    }
    fotos.forEach((f) => { URL.revokeObjectURL(f.url); URL.revokeObjectURL(f.thumb); });
    try { fotos = await FotosAPI.listar(); } catch (e) { fotos = []; }
    const grid = $('album-grid');
    grid.innerHTML = '';
    fotos.forEach((f, i) => {
      const li = document.createElement('li');
      li.className = 'shot';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Ver foto de ' + f.nombre + ', ' + hora(f.fecha) + ' h');
      const img = document.createElement('img');
      img.src = f.thumb || f.url;
      img.alt = '';
      img.loading = 'lazy';
      btn.appendChild(img);
      btn.addEventListener('click', () => { showFoto(i); viewer.showModal(); });
      const who = document.createElement('span');
      who.className = 'shot__who';
      who.textContent = f.nombre;
      li.append(btn, who);
      grid.appendChild(li);
    });
    $('album-total').textContent = String(fotos.length);
    $('album-empty').hidden = fotos.length > 0;
  }

  $('viewer-close').addEventListener('click', () => viewer.close());
  $('viewer-prev').addEventListener('click', () => showFoto(viewIndex - 1));
  $('viewer-next').addEventListener('click', () => showFoto(viewIndex + 1));
  viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
  viewer.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') showFoto(viewIndex - 1);
    if (e.key === 'ArrowRight') showFoto(viewIndex + 1);
  });

  renderRollo();
  renderAlbum();
  setInterval(() => { tickReveal(); renderRollo(); }, 30000);

  // Con base de datos: hora de revelado y horario de la cámara; reintenta fotos pendientes
  if (sb) {
    rpc('estado_evento').then((e) => {
      if (e.revelar_en) REVEAL_AT = Date.parse(e.revelar_en);
      if (e.fotos_desde) CAM_DESDE = Date.parse(e.fotos_desde);
      if (e.fotos_hasta) CAM_HASTA = Date.parse(e.fotos_hasta);
      const t = Date.now();
      camLlena = e.camara_abierta === false && t >= CAM_DESDE && t <= CAM_HASTA;
      renderRollo();
      renderAlbum();
    }).catch(() => { /* sin conexión: se queda con el horario de aquí */ });
    vaciarCola();
    setInterval(vaciarCola, 20000);
    window.addEventListener('online', vaciarCola);
  }
})();
