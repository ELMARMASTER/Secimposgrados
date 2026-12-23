# Clausura de Posgrados SECIM 2027

Sitio web para la ceremonia de Clausura de Posgrados SECIM 2027: confirmación de asistencia con pase y QR, programa, sede, recomendaciones de viaje y cámara desechable.

## Tecnologías

HTML · CSS · JavaScript · Supabase. No necesita compilarse.

## Estructura

- `config.js`: datos del evento que se llenan a mano y conexión a Supabase. **Lo que está vacío no aparece en la página.** La tabla de abajo dice qué cambia cada dato.
- `index.html`, `styles.css`, `app.js`: sitio principal (confirmación, pase, contador).
- `movimiento.js`: animaciones de los textos, recorrido del programa, lugares y partículas. Se apagan solas si la persona pidió menos movimiento en su equipo.
- `camara.js`: cámara desechable y álbum.
- `aviso-de-privacidad.html`: aviso de privacidad (borrador, faltan los datos entre corchetes).
- `supabase/`: esquema SQL de la base de datos.
- `assets/`: imágenes. En `assets/garra/` están las fotos de Garra graduado que entregó SECIM (1024 × 1536, fondo transparente) en piezas: `-cuerpo`, `-cabeza` y, donde hace falta, `-antebrazo`, `-manga` o `-delante`. En `assets/programa/` cada foto (900 × 1364) lleva `-fondo` y `-cabeza`; `foto.webp` va completa. Las piezas solo giran, no se deforman; sus ejes están en `styles.css`. `assets/vendor/qrcode.js` dibuja el QR (qrcode-generator, licencia MIT).

## Qué se llena en `config.js`

| Dato | Qué cambia en la página |
| --- | --- |
| `horaRegistro`, `horaInicio` | Aparecen en la portada, el pase, la recepción y el calendario. Si cambia la hora de inicio, ajusta también `inicio`, que usa el contador. |
| `fechaLimite` | Se anuncia en el registro y en las dudas. Al pasar ese día, el registro se cierra solo y cada quien puede seguir viendo su pase. |
| `matriculaEjemplo` | El formato que se muestra en el campo de la matrícula. |
| `whatsapp` | A dónde llegan los mensajes de cambios, lugares adicionales y dudas. |
| `horarios`, `ordenDelDia`, `artista`, `comida` | El detalle de cada momento del itinerario. |
| `sedeMapa`, `videoRecinto` | El punto exacto del mapa y el video del recinto (archivo MP4 o YouTube). |
| `portada` | La imagen que entregue el área de diseño. Vacía, se usa la portada provisional. |
| `redes` | El enlace del pie. |
| `lealitPase` | Enciende el botón «Agregar a mi Wallet» y hace que el QR del pase lo lea el personal con Lealit. Ver [Conexión con Lealit](#conexión-con-lealit). |
| `camara` | `true` enciende la cámara de los invitados, el álbum y su parte del aviso de privacidad. |

## Reglas del registro

- Se busca por **matrícula completa**. No importan los guiones, los espacios ni las mayúsculas.
- Cada matrícula genera su pase **una sola vez**, con hasta 3 acompañantes. Si vuelve a entrar, la página le muestra su pase.
- Los cambios los hace SECIM en Supabase, en la tabla `confirmaciones`: se edita la fila, o se borra para que la persona pueda registrarse otra vez. Lealit se entera solo, en 5 minutos o menos.

## Base de datos

**Antes de publicar esta versión hay que ejecutar `supabase/schema.sql`** en Supabase (SQL Editor). Se puede ejecutar sobre la base que ya existe sin perder datos. Cambia la búsqueda para que sea solo por matrícula, impide el registro doble y agrega la fecha límite.

La fecha límite va en dos lugares: `fechaLimite` en `config.js` (lo que se ve) y `confirmar_hasta` en la tabla `ajustes` (lo que de verdad cierra el registro). El cupo se cambia en `ajustes.cupo`.

## Conexión con Lealit

Al terminar el registro, la persona abre su pase en Lealit y lo guarda en Apple Wallet o Google Wallet. En la entrada, el personal escanea ese mismo QR y ve quién llega, con quién viene y quién necesita lugar accesible.

**Qué recibe Lealit:** el nombre de cada persona, quién es acompañante de quién y quién necesita lugar accesible. No recibe la matrícula ni el posgrado. El QR lleva una clave al azar, sin datos de la persona.

Se conecta una sola vez, en este orden:

1. En Supabase, abre el SQL Editor y ejecuta `supabase/schema.sql`.
2. Ahí mismo ejecuta `select public.crear_secreto_lealit();` y copia el resultado. Solo se muestra esa vez; si se pierde, se ejecuta de nuevo y el anterior deja de servir.
3. En Lealit, entra como superadmin al negocio de SECIM (tipo «Pases de evento»), baja a **Registro en otra página** y pega la Project URL, la clave pública y el secreto. Como fecha para borrar los nombres usa la del aviso de privacidad: **23 de mayo de 2027**.
4. Copia la dirección que te da esa pantalla en `lealitPase`, dentro de `config.js`. Termina en diagonal.

El secreto no va en `config.js` ni en ningún archivo de esta página: cualquiera podría leerlo ahí.

Si alguien se registró en otro equipo, la página no le muestra su QR, para no entregar el pase a quien solo conoce una matrícula. En la entrada lo buscan por su nombre.

## Cómo verlo

Sírvelo con cualquier servidor estático:

```bash
python -m http.server 5178
```

y abre `http://localhost:5178`.

## Modo de prueba

En `localhost` la página usa datos de ejemplo y no guarda nada en la base. Para probar, agrega al final de la dirección:

| Dirección | Qué hace |
| --- | --- |
| `?lealit` | Usa el registro y el Lealit de prueba de este equipo, si están corriendo. |
| `?db` | Usa la base de datos real. **Las confirmaciones sí se guardan.** |
| `?camara` | Muestra la cámara y la abre, aunque esté apagada en `config.js` o todavía no sea el día. |
| `?revelar` | Muestra el álbum ya revelado. |

Ejemplos para buscar (matrícula y primer apellido): `RENAPS-0142` Gómez (Ana), `RENAPS-0217` Pérez (Luis) y `RENAPS-0309` Díaz (Karla, que ya está registrada). «Empezar de cero» borra lo que hayas probado.

## Créditos de las fotos

*Sima de las Cotorras* (CC BY-SA 3.0) y *Las chiapanecas* (CC BY-SA 4.0) vienen de Wikimedia Commons. Su licencia pide conservar el crédito que está en el pie de la página.
