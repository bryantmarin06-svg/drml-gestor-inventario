# DRCL · Gestor de inventario

## Abrir la aplicación
1. **Descomprime el ZIP completo** (no abras los archivos desde dentro del ZIP).
2. Haz doble clic en `index.html` o `DRCL.html` desde la carpeta descomprimida.

Sin configuración arranca en **modo demostración** (datos de ejemplo en el navegador).
Con Firebase se recomienda usar *Live Server* o publicar la app.
`DRCL.html` incluye los estilos y recursos empaquetados; carga la interfaz, el acceso a Firebase y la configuración desde `js/`.
Si editas `js/` o `css/`, usa `index.html`.

## Conectar Firebase
1. En https://console.firebase.google.com crea un proyecto.
2. Agrega una **app web** y copia su configuración en `js/firebase-config.js`.
3. **Authentication > Método de acceso**: activa *Correo electrónico/contraseña*.
4. **Firestore Database**: crea la base de datos en modo producción.
5. **Firestore > Reglas**: publica el contenido de `firestore.rules`. También puedes desplegarlo con Firebase CLI desde esta carpeta:
   `firebase use --add` (elige el mismo `projectId` que aparece en `js/firebase-config.js`) y luego `firebase deploy --only firestore:rules`.
6. Desde la app, selecciona **Crear cuenta de empleado**. Si la cuenta autenticada aún no tiene perfil, la app lo crea como `empleado` (también recupera cuentas creadas antes de publicar estas reglas).
7. Para habilitar una cuenta de administrador, copia su **UID** desde **Authentication > Usuarios** y cambia en **Firestore > Datos** el campo `rol` del documento `usuarios/{UID}` a `admin`; luego cierra sesión y vuelve a entrar.

Las colecciones `productos` y `movimientos` se crean solas.
El registro es público: cualquier persona que acceda a la app puede crear una cuenta de empleado, consultar el inventario y registrar movimientos de stock.

## Publicar en internet (con HTTPS, necesario para la cámara en el celular)
    npm install -g firebase-tools
    firebase login
    firebase use --add
    firebase deploy

## Roles
| Acción | Administrador | Empleado |
|---|---|---|
| Ver productos e historial | Sí | Sí |
| Entradas y salidas de stock | Sí | Sí |
| Agregar productos | Sí | Sí |
| Modificar y eliminar | Sí | No |

## Seguridad
- Inicio de sesión con Firebase Authentication y recuperación de contraseña.
- Permisos y validación de datos aplicados en el servidor con `firestore.rules`.
- Cierre de sesión al cerrar la pestaña o tras 15 minutos de inactividad.
- Historial que no se puede editar ni borrar desde la app.
- Control de cambios simultáneos mediante transacciones y número de versión.
- Protección contra inyección de HTML y de fórmulas en el CSV; política CSP.
- La `apiKey` de Firebase no es secreta: la protección está en las reglas. No las dejes en modo prueba.
- Límite: la eliminación de productos la registra la app; las reglas la reservan a administradores pero no obligan a anotarla.
- Recomendado: activar **App Check** en la consola.

## Estructura
    DRCL.html              versión empaquetada (usa js/firebase-config.js)
    index.html
    js/arranque.js         aviso si algo falla al cargar
    css/styles.css
    js/app.js              interfaz y escáner
    js/datos-firebase.js   Firestore y Authentication
    js/datos-demo.js       modo demostración
    js/validar.js          validaciones
    js/firebase-config.js  tu configuración
    js/vendor/             librerías QR (html5-qrcode, Apache-2.0; qrcode-generator, MIT)
    firestore.rules        reglas de seguridad
    firebase.json          despliegue
