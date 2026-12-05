(() => {
"use strict";
const DRCL = window.DRCL = window.DRCL || {};
const { validarProducto, nuevoStock } = DRCL;

const CLAVE = "drcl-demo-v1";

const ejemplo = (codigo, nombre, categoria, precio, stock, stockMin, stockMax, ubicacion) =>
  ({ codigo, nombre, categoria, precio, stock, stockMin, stockMax, ubicacion, descripcion: "Producto de ejemplo", version: 1 });

function crearDatosDemo() {
  let estado = {
    productos: [
      ejemplo("DRCL-0001", "Camisa de lino blanca", "Ropa", 129900, 24, 8, 60, "Estante A1"),
      ejemplo("DRCL-0002", "Bolso de cuero negro", "Accesorios", 289000, 3, 5, 20, "Estante B2"),
      ejemplo("DRCL-0003", "Perfume rosa 50 ml", "Belleza", 174500, 0, 4, 30, "Vitrina 1")
    ],
    movimientos: []
  };
  try { estado = JSON.parse(localStorage.getItem(CLAVE)) || estado; } catch {}

  const usuario = { uid: "demo", correo: "demo@drcl.local", rol: "admin" };
  const oyentes = { productos: null, movimientos: null };
  let avisarSesion = () => {};
  const emitir = () => {
    oyentes.productos?.(estado.productos.map(p => ({ ...p })));
    oyentes.movimientos?.(estado.movimientos.map(m => ({ ...m, fecha: new Date(m.fecha) })));
  };
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch {} emitir(); };
  const anotar = (tipo, p, antes, despues, nota = "") => {
    estado.movimientos.unshift({ productoId: p.codigo, productoNombre: p.nombre, tipo, cantidad: despues - antes,
      stockAntes: antes, stockDespues: despues, nota, correo: usuario.correo, fecha: new Date().toISOString() });
    estado.movimientos.length = Math.min(estado.movimientos.length, 100);
  };
  const buscar = (id, version) => {
    const p = estado.productos.find(x => x.codigo === id);
    if (!p) throw new Error("El producto ya no existe.");
    if (version !== undefined && p.version !== version) throw new Error("Este producto cambió. Ábrelo de nuevo.");
    return p;
  };

  return {
    modo: "demo",
    onSesion(cb) { avisarSesion = cb; cb(null); },
    async entrar() { avisarSesion(usuario); },
    async salir() { avisarSesion(null); },
    escucharProductos(cb) { oyentes.productos = cb; emitir(); return () => { oyentes.productos = null; }; },
    escucharMovimientos(cb) { oyentes.movimientos = cb; emitir(); return () => { oyentes.movimientos = null; }; },
    async crear(d) {
      const p = validarProducto(d);
      if (estado.productos.some(x => x.codigo === p.codigo)) throw new Error("Ya existe un producto con ese ID.");
      estado.productos.push({ ...p, version: 1 }); anotar("creacion", p, 0, p.stock); guardar();
    },
    async editar(id, d, version) {
      const actual = buscar(id, version), p = validarProducto({ ...d, codigo: id }), antes = actual.stock;
      Object.assign(actual, p, { version: version + 1 }); anotar("edicion", p, antes, p.stock); guardar();
    },
    async ajustar(id, delta, nota) {
      const p = buscar(id), antes = p.stock;
      p.stock = nuevoStock(antes, delta); p.version++;
      anotar(delta > 0 ? "entrada" : "salida", p, antes, p.stock, nota); guardar();
    },
    async eliminar(id, version) {
      const p = buscar(id, version);
      estado.productos = estado.productos.filter(x => x !== p); anotar("eliminacion", p, p.stock, 0); guardar();
    }
  };
}
Object.assign(DRCL, { crearDatosDemo });
})();
