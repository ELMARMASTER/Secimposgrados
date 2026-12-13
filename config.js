// Datos de la clausura. Todo lo que falta por definir se llena aquí; lo que está vacío no se muestra en la página.
window.SECIM = {
  // Día y hora de inicio (los usa el contador). Mientras las horas estén vacías, la página solo muestra el día.
  inicio: '2027-05-16T10:00:00-06:00',
  duracionHoras: 3,
  horaRegistro: '',                   // hora de llegada, ej. '9:00 h'
  horaInicio: '',                     // inicio del evento, ej. '10:00 h'
  fechaLimite: '',                    // último día para confirmar, ej. '2027-04-30'. Al pasar, el registro se cierra solo.
  matriculaEjemplo: 'SEC-2025-0000',  // formato que se muestra en el campo de la matrícula

  // Contacto. WhatsApp con lada de país y sin espacios (es el que aparece en secim.edu.mx). Vacío = se ofrece llamar.
  whatsapp: '529612725497',
  redes: { texto: 'Facebook de SECIM', enlace: 'https://www.facebook.com/share/1HYeBgmsG2/' },

  // Itinerario
  horarios: ['', '', '', '', '', ''], // recepción, entrada cultural, ceremonia, entrega, foto, comida
  artista: { nombre: '', foto: '', texto: '' }, // invitado de la entrada cultural: foto en vertical y trayectoria
  ordenDelDia: [],                    // ej. ['10:00 Honores a la bandera', '10:10 Mensaje de la rectoría']
  comida: [],                         // negocios invitados, ej. [{ nombre: 'Nombre', que: 'Tacos y aguas frescas' }]

  // Sede
  sedeMapa: '',                       // ubicación exacta, ej. '16.7530,-93.1390'. Vacía = se busca por nombre.
  videoRecinto: '',                   // 'assets/recinto.mp4' o un enlace de YouTube. Se reproduce solo, sin sonido y en bucle.

  // Portada que entregue el área de diseño. Vacía = portada provisional.
  portada: {
    fondo: '',                        // 2560 × 1440 px
    fondoCelular: '',                 // 1080 × 1920 px
    garra: ''                         // PNG transparente de 1200 × 2080 px, o 'ninguna' si ya viene en el fondo
  },

  // Cámara desechable y álbum de los invitados (complemento). false = no aparece en la página.
  camara: false,

  // Supabase: Project URL y clave pública (anon / publishable). NUNCA la service_role.
  supabaseUrl: 'https://gnbxsbhtgcshhcpmmrts.supabase.co',
  supabaseKey: 'sb_publishable_Utk3XzS7fVJ2qVztgMApUQ_9u9rMYre',

  // Lealit: dirección de los pases (la da Lealit > Negocios > SECIM > Registro en otra página). Termina en diagonal.
  // Vacía = sin botón de Wallet y el QR lleva la matrícula.
  lealitPase: ''                      // ej. 'https://tarjeta.lealit.com/p/secim/'
};

// En la computadora (localhost o archivo abierto directo) se usan datos de ejemplo para no tocar la base real.
// Para probar con la base de datos de verdad: ?db
window.SECIM.local = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname);
window.SECIM.prueba = window.SECIM.local && !new URLSearchParams(location.search).has('db');
// Para probar el registro junto con Lealit, los dos en esta computadora: ?lealit
if (window.SECIM.prueba && new URLSearchParams(location.search).has('lealit')) {
  Object.assign(window.SECIM, {
    prueba: false,
    supabaseUrl: 'http://localhost:5181',
    supabaseKey: 'local',
    lealitPase: 'http://localhost:8085/p/secim-posgrados/'
  });
}
