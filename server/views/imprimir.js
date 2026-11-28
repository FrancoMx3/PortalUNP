(function () {
  "use strict";

  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
  var hoja = document.getElementById("hoja");
  var tipo = new URLSearchParams(location.search).get("doc") || "ficha";

  function el(etiqueta, atributos, hijos) {
    var nodo = document.createElement(etiqueta);
    Object.keys(atributos || {}).forEach(function (clave) {
      if (clave === "texto") nodo.textContent = atributos[clave];
      else nodo.setAttribute(clave, atributos[clave]);
    });
    (hijos || []).forEach(function (hijo) {
      if (hijo) nodo.appendChild(typeof hijo === "string" ? document.createTextNode(hijo) : hijo);
    });
    return nodo;
  }

  function fechaLarga(iso) {
    if (!iso) return "—";
    var p = String(iso).slice(0, 10).split("-");
    return Number(p[2]) + " de " + MESES[Number(p[1]) - 1] + " de " + p[0];
  }

  function hora(h) {
    if (!h) return "—";
    var p = String(h).split(":");
    var n = Number(p[0]);
    return (n % 12 || 12) + ":" + p[1] + (n < 12 ? " a. m." : " p. m.");
  }

  function tabla(filas) {
    return el("table", { class: "datos" }, [
      el("tbody", {}, filas.map(function (f) {
        return el("tr", {}, [el("th", { texto: f[0] }), el("td", { texto: f[1] == null || f[1] === "" ? "—" : String(f[1]) })]);
      }))
    ]);
  }

  function encabezado(titulo, subtitulo) {
    return el("header", { class: "encabezado" }, [
      el("img", { src: "img/EscudoUNP.png", alt: "Escudo de la UNP" }),
      el("div", {}, [
        el("h1", { texto: "Universidad Nacional de Piura" }),
        el("p", { texto: "Oficina Central de Admisión · Sistema Integrado de Gestión" })
      ]),
      el("div", { class: "doc" }, [el("b", { texto: titulo }), el("span", { texto: subtitulo })])
    ]);
  }

  function pie(texto) {
    return el("div", { class: "pie", texto: texto + " · Generado el " + new Date().toLocaleString("es-PE") + " · Datos de demostración." });
  }

  function nombreCompleto(p) {
    return p.nombres + " " + p.apellidos;
  }

  function ficha(d) {
    var p = d.postulante;
    var pg = d.pago;
    return [
      encabezado("Ficha de registro", p.convocatoria),
      el("h2", { texto: "Datos del postulante" }),
      tabla([
        ["Código de postulante", p.codigo],
        ["Apellidos y nombres", p.apellidos + ", " + p.nombres],
        ["DNI", p.dni],
        ["Correo institucional", p.email],
        ["Correo personal", p.emailPersonal],
        ["Teléfono", p.telefono],
        ["Modalidad", p.modalidad],
        ["Escuela profesional", p.escuela],
        ["Área", p.area],
        ["Turno del examen", p.turno]
      ]),
      el("h2", { texto: "Pago de inscripción" }),
      tabla([
        ["Referencia", pg && pg.referencia],
        ["Fecha", pg && fechaLarga(pg.fecha)],
        ["Monto", pg ? "S/ " + Number(pg.monto).toFixed(2) : ""],
        ["Estado", pg ? pg.estado + " (pago simulado)" : "Pendiente"]
      ]),
      el("h2", { texto: "Estado del proceso" }),
      el("table", { class: "lista" }, [
        el("thead", {}, [el("tr", {}, [el("th", { texto: "Etapa" }), el("th", { texto: "Fecha" }), el("th", { texto: "Estado" })])]),
        el("tbody", {}, d.etapas.map(function (e) {
          return el("tr", {}, [
            el("td", { texto: e.codigo + " · " + e.nombre }),
            el("td", { texto: e.fecha ? fechaLarga(e.fecha) : "—" }),
            el("td", { texto: e.estado })
          ]);
        }))
      ]),
      el("div", { class: "nota", texto: "Esta ficha es una constancia de registro y no reemplaza al ticket de postulante. El ticket se emite cuando la Oficina Central de Admisión aprueba tus documentos." }),
      pie("Ficha de registro de " + nombreCompleto(p))
    ];
  }

  function comprobante(d) {
    var p = d.postulante;
    var pg = d.pago;
    if (!pg) return [encabezado("Comprobante de pago", p.convocatoria), el("p", { class: "aviso", texto: "Todavía no hay un pago registrado." })];
    return [
      encabezado("Comprobante de pago", p.convocatoria),
      el("h2", { texto: "Detalle del pago" }),
      tabla([
        ["Postulante", nombreCompleto(p)],
        ["DNI", p.dni],
        ["Correo institucional", p.email],
        ["Concepto", "Derecho de inscripción (S/ 350.00) y carpeta de postulante (S/ 50.00)"],
        ["Referencia", pg.referencia],
        ["Fecha", fechaLarga(pg.fecha)],
        ["Monto total", "S/ " + Number(pg.monto).toFixed(2)],
        ["Estado", pg.estado + " (pago simulado)"]
      ]),
      el("div", { class: "nota", texto: "Este comprobante acredita un pago de demostración. No corresponde a un cobro real." }),
      pie("Comprobante " + pg.referencia)
    ];
  }

  var GENERADORES = { ficha: ficha, comprobante: comprobante };

  function mostrar(nodos) {
    hoja.textContent = "";
    nodos.forEach(function (n) { hoja.appendChild(n); });
  }

  document.getElementById("imprimir").addEventListener("click", function () { window.print(); });

  fetch("/api/me", { credentials: "same-origin" })
    .then(function (r) {
      if (r.status === 401) throw new Error("Inicia sesión en el portal para ver este documento.");
      if (!r.ok) throw new Error("No se pudo cargar el documento.");
      return r.json();
    })
    .then(function (d) {
      var generar = GENERADORES[tipo] || ficha;
      mostrar(generar(d));
      document.title = (tipo === "comprobante" ? "Comprobante" : tipo === "ticket" ? "Ticket" : "Ficha") + " · " + nombreCompleto(d.postulante);
    })
    .catch(function (error) {
      mostrar([el("p", { class: "aviso", texto: error.message })]);
    });

  window.PortalImpresion = { el: el, tabla: tabla, encabezado: encabezado, pie: pie, fechaLarga: fechaLarga, hora: hora, generadores: GENERADORES };
})();
