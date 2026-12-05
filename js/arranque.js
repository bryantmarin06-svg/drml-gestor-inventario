window.addEventListener("load", () => {
  setTimeout(() => {
    const acceso = document.getElementById("acceso"), app = document.getElementById("app");
    const aviso = document.getElementById("cargando");
    if (acceso.hidden && app.hidden) {
      aviso.hidden = false;
      aviso.textContent = "La aplicación no pudo iniciar. Descomprime el ZIP completo antes de abrirla, o usa el archivo DRCL.html.";
    }
  }, 5000);
});
