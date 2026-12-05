(() => {
"use strict";
const DRCL = window.DRCL = window.DRCL || {};
const { validarProducto, nuevoStock } = DRCL;

const BASE = "https://www.gstatic.com/firebasejs/13.4.0";

async function crearDatosFirebase(config, sdk) {
  const [appM, authM, fs] = sdk || await Promise.all([
    import(`${BASE}/firebase-app.js`),
    import(`${BASE}/firebase-auth.js`),
    import(`${BASE}/firebase-firestore.js`)
  ]);
  const app = appM.initializeApp(config);
  const auth = authM.getAuth(app);
  const db = fs.getFirestore(app);
  // La sesión termina al cerrar la pestaña.
  await authM.setPersistence(auth, authM.browserSessionPersistence);
  return adaptador(fs, db, authM, auth);
}

function adaptador(fs, db, authM, auth) {
  let usuario = null;
  const refProducto = id => fs.doc(db, "productos", id);
  const nuevoMov = () => fs.doc(fs.collection(db, "movimientos"));

  const movimiento = (tipo, p, antes, despues, nota = "") => ({
    productoId: p.codigo, productoNombre: p.nombre, tipo,
    cantidad: despues - antes, stockAntes: antes, stockDespues: despues,
    nota: String(nota).slice(0, 200),
    uid: usuario.uid, correo: usuario.correo, fecha: fs.serverTimestamp()
  });
  const sello = (version, mov) => ({
    version, ultimoMov: mov.id, actualizadoEn: fs.serverTimestamp(), actualizadoPor: usuario.uid
  });
  async function leer(tx, id, version) {
    const snap = await tx.get(refProducto(id));
    if (!snap.exists()) throw new Error("El producto ya no existe.");
    const p = snap.data();
    if (version !== undefined && p.version !== version) throw new Error("Otra persona modificó este producto. Ábrelo de nuevo.");
    return p;
  }

  return {
    modo: "firebase",
    onSesion(cb, alFallar) {
      authM.onAuthStateChanged(auth, async u => {
        usuario = null;
        if (!u) return cb(null);
        try {
          const referenciaPerfil = fs.doc(db, "usuarios", u.uid);
          const perfil = await fs.getDoc(referenciaPerfil);
          let rol;
          if (perfil.exists()) {
            rol = perfil.data().rol;
          } else {
            await fs.setDoc(referenciaPerfil, { rol: "empleado" });
            rol = "empleado";
          }
          if (!["admin", "empleado"].includes(rol)) {
            await authM.signOut(auth);
            return alFallar("Tu cuenta no tiene permisos asignados. Pide acceso al administrador.");
          }
          usuario = { uid: u.uid, correo: u.email, rol };
          cb(usuario);
        } catch (e) {
          await authM.signOut(auth);
          const permisoDenegado = e.code === "permission-denied" || e.code === "firestore/permission-denied";
          alFallar(permisoDenegado
            ? "Firestore rechazó el perfil. Publica firestore.rules actualizado en el mismo proyecto de Firebase y vuelve a iniciar sesión."
            : "No se pudo leer o crear tu perfil en Firestore. Verifica que Firestore exista y que haya conexión.");
        }
      });
    },
    entrar: (c, k) => authM.signInWithEmailAndPassword(auth, c, k),
    registrar: (c, k) => authM.createUserWithEmailAndPassword(auth, c, k),
    salir: () => authM.signOut(auth),
    recuperar: c => authM.sendPasswordResetEmail(auth, c),

    escucharProductos: (cb, err) => fs.onSnapshot(fs.collection(db, "productos"),
      s => cb(s.docs.map(d => d.data())), err),
    escucharMovimientos: (cb, err) => fs.onSnapshot(
      fs.query(fs.collection(db, "movimientos"), fs.orderBy("fecha", "desc"), fs.limit(100)),
      s => cb(s.docs.map(d => {
        const m = d.data({ serverTimestamps: "estimate" });
        return { ...m, fecha: m.fecha.toDate() };
      })), err),

    async crear(datos) {
      const p = validarProducto(datos);
      await fs.runTransaction(db, async tx => {
        if ((await tx.get(refProducto(p.codigo))).exists()) throw new Error("Ya existe un producto con ese ID.");
        const m = nuevoMov();
        tx.set(refProducto(p.codigo), { ...p, ...sello(1, m), creadoEn: fs.serverTimestamp() });
        tx.set(m, movimiento("creacion", p, 0, p.stock));
      });
    },
    async editar(id, datos, version) {
      const p = validarProducto({ ...datos, codigo: id });
      await fs.runTransaction(db, async tx => {
        const antes = await leer(tx, id, version);
        const m = nuevoMov();
        tx.update(refProducto(id), { ...p, ...sello(antes.version + 1, m) });
        tx.set(m, movimiento("edicion", p, antes.stock, p.stock));
      });
    },
    async ajustar(id, delta, nota) {
      await fs.runTransaction(db, async tx => {
        const p = await leer(tx, id);
        const stock = nuevoStock(p.stock, delta);
        const m = nuevoMov();
        tx.update(refProducto(id), { stock, ...sello(p.version + 1, m) });
        tx.set(m, movimiento(delta > 0 ? "entrada" : "salida", p, p.stock, stock, nota));
      });
    },
    async eliminar(id, version) {
      await fs.runTransaction(db, async tx => {
        const p = await leer(tx, id, version);
        tx.delete(refProducto(id));
        tx.set(nuevoMov(), movimiento("eliminacion", p, p.stock, 0));
      });
    }
  };
}
Object.assign(DRCL, { crearDatosFirebase });
})();
