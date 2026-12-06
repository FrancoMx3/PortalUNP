(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var usuario = null;
  var pagina = 1;
  var periodoAplicado = "";
  var consultaReporte = 0;
  var totalPaginas = 1;
  var NOMBRES_DOC = { foto: "Foto del postulante", dni_frente: "DNI (frente)", dni_reverso: "DNI (reverso)" };

  function api(url, opciones) {
    return fetch(url, Object.assign({ credentials: "same-origin" }, opciones)).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (datos) {
        if (!r.ok) {
          var error = new Error(datos.error || "No se pudo completar la operación.");
          error.status = r.status;
          throw error;
        }
        return datos;
      });
    }, function () {
      var error = new Error("No hay conexión con el servidor.");
      error.status = 0;
      throw error;
    });
  }

  function enviar(url, metodo, cuerpo) {
    return api(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo || {}) });
  }

  function el(etiqueta, atributos, hijos) {
    var nodo = document.createElement(etiqueta);
    Object.keys(atributos || {}).forEach(function (clave) {
      if (clave === "texto") nodo.textContent = atributos[clave];
      else if (clave === "onclick") nodo.addEventListener("click", atributos[clave]);
      else nodo.setAttribute(clave, atributos[clave]);
    });
    (hijos || []).forEach(function (hijo) {
      if (hijo != null) nodo.appendChild(typeof hijo === "string" ? document.createTextNode(hijo) : hijo);
    });
    return nodo;
  }

  function chip(estado) {
    return el("span", { class: "chip c-" + String(estado || "").replace(/[^A-Za-z]/g, ""), texto: estado || "—" });
  }

  function toast(texto) {
    var t = $("toast");
    t.textContent = texto;
    t.classList.remove("hidden");
    clearTimeout(toast.h);
    toast.h = setTimeout(function () { t.classList.add("hidden"); }, 4200);
  }

  function puede(permiso) {
    return !!usuario && usuario.permisos.indexOf(permiso) !== -1;
  }

  function limpiar(nodo) {
    while (nodo.firstChild) nodo.removeChild(nodo.firstChild);
    return nodo;
  }

  function fila(celdas, alClic) {
    var tr = el("tr", alClic ? { class: "click", tabindex: "0" } : {}, celdas.map(function (c) {
      return el("td", {}, [typeof c === "string" || typeof c === "number" ? String(c) : c]);
    }));
    if (alClic) {
      tr.addEventListener("click", alClic);
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter") alClic(); });
    }
    return tr;
  }

  function vacio(tbody, columnas, texto) {
    tbody.appendChild(el("tr", {}, [el("td", { colspan: String(columnas), class: "adm-vacio", texto: texto })]));
  }

  // ---------- Acceso ----------
  $("formAcceso").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("admEmail").value.trim().toLowerCase();
    var clave = $("admClave").value;
    if (!/^[^\s@]+@unp\.edu\.pe$/.test(email) || !clave) {
      $("accesoError").textContent = "Ingresa tu correo @unp.edu.pe y tu contraseña.";
      return;
    }
    var boton = e.target.querySelector("button");
    boton.disabled = true;
    enviar("/api/admin/login", "POST", { email: email, password: clave })
      .then(entrar)
      .catch(function (error) { $("accesoError").textContent = error.message; })
      .then(function () { boton.disabled = false; });
  });

  function entrar(datos) {
    usuario = datos;
    $("accesoError").textContent = "";
    $("admClave").value = "";
    $("acceso").classList.add("hidden");
    $("panel").classList.remove("hidden");
    $("admUsuario").textContent = datos.nombres + " " + datos.apellidos + " · " + datos.cargo;
    document.querySelectorAll("[data-permiso]").forEach(function (nodo) {
      nodo.classList.toggle("hidden", !puede(nodo.getAttribute("data-permiso")));
    });
    $("periodoReporte").reset();
    periodoAplicado = "";
    mostrarTab(puede("ver_postulantes") ? "postulantes" : "reportes");
  }

  $("salir").onclick = function () {
    consultaReporte++;
    ["resumen", "repArea", "repEscuela", "repAulas", "listaPostulantes"].forEach(function (id) { limpiar($(id)); });
    clearInterval(temporizadorMonitoreo);
    api("/api/admin/logout", { method: "POST" }).catch(function () {});
    usuario = null;
    $("panel").classList.add("hidden");
    $("acceso").classList.remove("hidden");
  };

  // ---------- Pestañas ----------
  function mostrarTab(nombre) {
    ["postulantes", "reportes", "auditoria", "monitoreo"].forEach(function (t) {
      $("tab-" + t).classList.toggle("hidden", t !== nombre);
    });
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-tab") === nombre);
    });
    if (nombre === "postulantes") cargarPostulantes();
    if (nombre === "reportes") cargarReportes();
    if (nombre === "auditoria") cargarAuditoria();
    clearInterval(temporizadorMonitoreo);
    if (nombre === "monitoreo") {
      cargarMonitoreo();
      temporizadorMonitoreo = setInterval(cargarMonitoreo, 15000);
    }
  }

  document.querySelectorAll("#tabs button").forEach(function (b) {
    b.onclick = function () { mostrarTab(b.getAttribute("data-tab")); };
  });

  function manejarError(error) {
    if (error.status === 401) {
      toast("Tu sesión expiró. Ingresa de nuevo.");
      $("salir").onclick();
    } else {
      toast(error.message);
    }
  }

  // ---------- Postulantes ----------
  function cargarPostulantes() {
    var parametros = new URLSearchParams({
      q: $("fTexto").value.trim(),
      estado: $("fEstado").value,
      area: $("fArea").value,
      pagina: String(pagina)
    });
    api("/api/admin/postulantes?" + parametros.toString()).then(function (datos) {
      var tbody = limpiar($("listaPostulantes"));
      totalPaginas = Math.max(1, Math.ceil(datos.total / datos.porPagina));
      $("paginaInfo").textContent = "Página " + datos.pagina + " de " + totalPaginas + " · " + datos.total + " postulantes";
      if (!datos.filas.length) return vacio(tbody, 6, "No hay postulantes con esos filtros.");
      datos.filas.forEach(function (p) {
        tbody.appendChild(fila([
          p.codigo,
          el("div", {}, [el("b", { texto: p.apellidos + ", " + p.nombres }), el("small", { texto: p.email })]),
          p.dni || "—",
          el("div", {}, [String(p.escuela || "—"), el("small", { texto: p.areaCodigo ? "Área " + p.areaCodigo : "" })]),
          chip(p.estadoDocumentos),
          p.completadoEn || "—"
        ], function () { abrirDetalle(p.id); }));
      });
    }).catch(manejarError);
  }

  $("buscar").onclick = function () { pagina = 1; cargarPostulantes(); };
  $("fTexto").addEventListener("keydown", function (e) { if (e.key === "Enter") $("buscar").onclick(); });
  $("prev").onclick = function () { if (pagina > 1) { pagina -= 1; cargarPostulantes(); } };
  $("next").onclick = function () { if (pagina < totalPaginas) { pagina += 1; cargarPostulantes(); } };

  function kv(pares) {
    var caja = el("div", { class: "adm-kv" });
    pares.forEach(function (p) {
      if (p[1] === undefined) return;
      caja.appendChild(el("b", { texto: p[0] }));
      caja.appendChild(el("span", { texto: p[1] == null || p[1] === "" ? "—" : String(p[1]) }));
    });
    return caja;
  }

  function seccion(titulo, contenido) {
    return el("div", { class: "adm-seccion" }, [el("h3", { texto: titulo })].concat(contenido));
  }

  function abrirDetalle(id) {
    api("/api/admin/postulantes/" + id).then(function (d) {
      var p = d.postulante;
      $("detTitulo").textContent = p.apellidos + ", " + p.nombres;
      var cuerpo = limpiar($("detCuerpo"));
      cuerpo.appendChild(kv([
        ["Código", p.codigo], ["DNI", p.dni], ["Correo institucional", p.email],
        ["Correo personal", puede("ver_datos_sensibles") ? p.emailPersonal : undefined],
        ["Teléfono", puede("ver_datos_sensibles") ? p.telefono : undefined],
        ["Escuela", p.escuela], ["Área", p.area], ["Turno", p.turno], ["Modalidad", p.modalidad],
        ["Registro completo", p.completadoEn]
      ]));

      if (d.pago) {
        cuerpo.appendChild(seccion("Pago", [kv([
          ["Estado", d.pago.estado],
          ["Referencia", d.pago.referencia], ["Monto", d.pago.monto ? "S/ " + Number(d.pago.monto).toFixed(2) : undefined],
          ["Fecha", d.pago.fecha]
        ])]));
      }

      var estadoDocs = el("div", {}, [chip(p.estadoDocumentos), p.observacionDocumentos ? el("p", { class: "adm-vacio", texto: "Observación: " + p.observacionDocumentos }) : null]);
      var bloqueDocs = [estadoDocs];
      if (d.documentos.length) {
        bloqueDocs.push(el("div", { class: "adm-docs" }, d.documentos.map(function (tipo) {
          var url = "/api/admin/postulantes/" + p.id + "/documentos/" + tipo;
          return el("figure", {}, [
            el("a", { href: url, target: "_blank", rel: "noopener" }, [el("img", { src: url, alt: NOMBRES_DOC[tipo], loading: "lazy" })]),
            el("figcaption", { texto: NOMBRES_DOC[tipo] })
          ]);
        })));
      } else if (!puede("ver_documentos")) {
        bloqueDocs.push(el("p", { class: "adm-vacio", texto: "Tu rol no permite ver las imágenes del DNI." }));
      }
      bloqueDocs.push(el("p", { texto: "Reenvíos utilizados: " + Math.min(p.reenvios, 3) + " de 3." }));
      if (puede("verificar_documentos") && p.estadoDocumentos !== "Aprobado" &&
          (p.estadoDocumentos === "Pendiente" || p.reenvios >= 3)) {
        var acciones = el("div", { class: "adm-botones" });
        acciones.appendChild(el("button", { type: "button", class: "b-ok", texto: "Aprobar documentos",
          onclick: function () { verificar(p.id, "Aprobado", ""); } }));
        if (p.reenvios >= 3) {
          acciones.appendChild(el("button", { type: "button", class: "b-obs", texto: "Dar de baja del proceso",
            onclick: function () {
              if (!window.confirm("¿Dar de baja a " + p.nombres + " " + p.apellidos + "? Se devolverá su pago de inscripción y solo podrá registrarse en el próximo proceso.")) return;
              enviar("/api/admin/postulantes/" + p.id, "DELETE").then(function (r) {
                $("cerrarDetalle").onclick();
                cargarPostulantes();
                toast(r.devolucion
                  ? "Postulación dada de baja. Pago " + r.devolucion.referencia + " devuelto (S/ " + Number(r.devolucion.monto).toFixed(2) + ")."
                  : "Postulación dada de baja.");
              }).catch(manejarError);
            } }));
        } else {
          var nota = el("textarea", { placeholder: "Describe la corrección necesaria", maxlength: "300" });
          bloqueDocs.push(nota);
          acciones.appendChild(el("button", { type: "button", class: "b-obs", texto: "Observar",
            onclick: function () { verificar(p.id, "Observado", nota.value); } }));
        }
        bloqueDocs.push(acciones);
      }
      cuerpo.appendChild(seccion("Documentos", bloqueDocs));

      var bloqueTicket = [];
      if (d.ticket) {
        bloqueTicket.push(kv([
          ["Código", d.ticket.codigo], ["Turno", d.ticket.turno], ["Aula", d.ticket.aula + " · " + d.ticket.pabellon],
          ["Asiento", d.ticket.asiento], ["Puerta", d.ticket.puerta], ["Emitido", d.ticket.emitidoEn]
        ]));
        if (puede("anular_ticket")) {
          bloqueTicket.push(el("div", { class: "adm-botones" }, [
            el("button", { type: "button", class: "b-peligro", texto: "Anular ticket", onclick: function () { anularTicket(p.id); } })
          ]));
        }
      } else {
        bloqueTicket.push(el("p", { class: "adm-vacio", texto: p.estadoDocumentos === "Aprobado" ? "Aprobado, sin ticket emitido." : "Se emite al aprobar los documentos." }));
        if (puede("emitir_ticket") && p.estadoDocumentos === "Aprobado") {
          bloqueTicket.push(el("div", { class: "adm-botones" }, [
            el("button", { type: "button", class: "b-neutro", texto: "Emitir ticket", onclick: function () { emitirTicket(p.id); } })
          ]));
        }
      }
      cuerpo.appendChild(seccion("Ticket de postulante", bloqueTicket));

      if (puede("restablecer_contrasena")) {
        var resultado = el("div");
        cuerpo.appendChild(seccion("Acceso del postulante", [
          el("p", { class: "adm-vacio", texto: "Confirma la identidad del postulante (DNI físico o videollamada) antes de restablecer." }),
          el("div", { class: "adm-botones" }, [
            el("button", { type: "button", class: "b-neutro", texto: "Generar contraseña temporal", onclick: function () { restablecer(p.id, resultado); } })
          ]),
          resultado
        ]));
      }

      if (d.validaciones.length) {
        cuerpo.appendChild(seccion("Historial de verificación", [el("div", { class: "adm-tabla" }, [el("table", {}, [
          el("tbody", {}, d.validaciones.map(function (v) {
            return fila([v.fecha, chip(v.resultado), el("div", {}, [v.usuario, el("small", { texto: v.observacion || "" })])]);
          }))
        ])])]));
      }

      if (d.historial) {
        cuerpo.appendChild(seccion("Auditoría del postulante", [el("div", { class: "adm-tabla" }, [el("table", {}, [
          el("tbody", {}, d.historial.length ? d.historial.map(function (h) {
            return fila([h.fecha, h.accion, el("div", {}, [h.actor, el("small", { texto: h.detalle || "" })])]);
          }) : [el("tr", {}, [el("td", { class: "adm-vacio", texto: "Sin eventos." })])])
        ])])]));
      }

      $("detalle").classList.remove("hidden");
    }).catch(manejarError);
  }

  $("cerrarDetalle").onclick = function () { $("detalle").classList.add("hidden"); };
  $("detalle").addEventListener("click", function (e) { if (e.target === $("detalle")) $("cerrarDetalle").onclick(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") $("cerrarDetalle").onclick(); });

  function verificar(id, resultado, observacion) {
    enviar("/api/admin/postulantes/" + id + "/verificacion", "POST", { resultado: resultado, observacion: observacion })
      .then(function (r) {
        if (r.ticket) toast("Documentos aprobados. Ticket " + r.ticket.codigo + " emitido.");
        else if (r.avisoTicket) toast("Documentos aprobados. " + r.avisoTicket);
        else toast(resultado === "Aprobado" ? "Documentos aprobados." : "Documentos observados. El postulante verá la observación.");
        abrirDetalle(id);
        cargarPostulantes();
      })
      .catch(manejarError);
  }

  function emitirTicket(id) {
    enviar("/api/admin/postulantes/" + id + "/ticket", "POST").then(function (t) {
      toast("Ticket " + t.codigo + " emitido.");
      abrirDetalle(id);
    }).catch(manejarError);
  }

  function anularTicket(id) {
    var motivo = window.prompt("Motivo de la anulación (mínimo 10 caracteres):");
    if (motivo === null) return;
    enviar("/api/admin/postulantes/" + id + "/ticket", "DELETE", { motivo: motivo }).then(function () {
      toast("Ticket anulado.");
      abrirDetalle(id);
    }).catch(manejarError);
  }

  function restablecer(id, contenedor) {
    enviar("/api/admin/postulantes/" + id + "/restablecer-contrasena", "POST").then(function (r) {
      limpiar(contenedor).appendChild(el("div", { class: "adm-temporal" }, [
        "Contraseña temporal para " + r.email + ": ",
        el("b", { texto: r.temporal }),
        el("br"),
        "Entrégala solo al postulante. Las sesiones abiertas de esa cuenta se cerraron."
      ]));
    }).catch(manejarError);
  }

  // ---------- Reportes ----------
  $("periodoReporte").onsubmit = function (evento) {
    evento.preventDefault();
    var desde = $("altaDesde").value;
    var hasta = $("altaHasta").value;
    if (desde && hasta && desde > hasta) return toast("La fecha inicial debe ser anterior o igual a la final.");
    var parametros = new URLSearchParams();
    if (desde) parametros.set("desde", desde);
    if (hasta) parametros.set("hasta", hasta);
    cargarReportes(parametros.size ? "?" + parametros.toString() : "");
  };

  function cargarReportes(periodo) {
    if (periodo === undefined) periodo = periodoAplicado;
    var consulta = ++consultaReporte;
    api("/api/admin/reportes" + periodo).then(function (r) {
      if (consulta !== consultaReporte) return;
      periodoAplicado = periodo;
      var tarjetas = [
        ["Postulantes registrados", r.resumen.registrados],
        ["Registros sin completar", r.resumen.borradores],
        ["Pagos validados", r.resumen.pagos],
        ["Documentos pendientes", r.resumen.pendientes],
        ["Documentos observados", r.resumen.observados],
        ["Documentos aprobados", r.resumen.aprobados],
        ["Pagos devueltos", r.resumen.devoluciones],
        ["Pagos sin registro completo", r.resumen.pagosSinCompletar]
      ];
      if (r.resumen.recaudado !== undefined) tarjetas.push(["Recaudación simulada", "S/ " + Number(r.resumen.recaudado).toFixed(2)]);
      if (r.resumen.devuelto !== undefined) tarjetas.push(["Monto devuelto", "S/ " + Number(r.resumen.devuelto).toFixed(2)]);
      if (r.resumen.montoSinCompletar !== undefined) tarjetas.push(["Monto sin registro completo", "S/ " + Number(r.resumen.montoSinCompletar).toFixed(2)]);
      var caja = limpiar($("resumen"));
      tarjetas.forEach(function (t) { caja.appendChild(el("div", { class: "card" }, [el("small", { texto: t[0] }), el("b", { texto: String(t[1]) })])); });

      var area = limpiar($("repArea"));
      r.porArea.forEach(function (a) { area.appendChild(fila([a.codigo + " · " + a.nombre, a.turno, a.vacantes, a.postulantes])); });

      var aulas = limpiar($("repAulas"));
      if (!r.ocupacion.length) vacio(aulas, 4, "Sin tickets emitidos.");
      r.ocupacion.forEach(function (o) {
        var porcentaje = Math.round((o.ocupados / o.aforo) * 100);
        aulas.appendChild(fila([o.turno, o.aula, o.pabellon, el("div", {}, [o.ocupados + " / " + o.aforo + " (" + porcentaje + " %)", el("div", { class: "barra" }, [el("i", { style: "width:" + porcentaje + "%" })])])]));
      });

      var escuelas = limpiar($("repEscuela"));
      r.porEscuela.forEach(function (e) { escuelas.appendChild(fila([e.nombre, e.area, e.vacantes, e.postulantes])); });
    }).catch(manejarError);
  }

  $("exportar").onclick = function () { location.href = "/api/admin/reportes/postulantes.csv" + periodoAplicado; };

  // ---------- Auditoría ----------
  function cargarAuditoria() {
    api("/api/admin/auditoria?limite=200").then(function (filas) {
      var tbody = limpiar($("listaAuditoria"));
      if (!filas.length) return vacio(tbody, 6, "Sin eventos registrados.");
      filas.forEach(function (a) {
        tbody.appendChild(fila([a.fecha, a.actor || a.actorTipo, a.accion, a.postulanteId || "—", a.detalle || "—", a.ip || "—"]));
      });
    }).catch(manejarError);
  }

  // ---------- Monitoreo ----------
  var temporizadorMonitoreo = null;

  function duracion(segundos) {
    var h = Math.floor(segundos / 3600), m = Math.floor((segundos % 3600) / 60);
    return h + " h " + m + " min";
  }

  function detalleEvento(e) {
    var partes = [];
    if (e.metodo) partes.push(e.metodo + " " + e.ruta + " → " + e.estado + " (" + e.ms + " ms)");
    ["detalle", "error", "estado", "version", "actorTipo"].forEach(function (k) {
      if (e[k] !== undefined && !(e.metodo && k === "estado")) partes.push(k + ": " + e[k]);
    });
    return partes.join(" · ") || "—";
  }

  function cargarMonitoreo() {
    var nivel = $("monNivel").value;
    api("/api/admin/monitoreo?limite=150" + (nivel ? "&nivel=" + nivel : "")).then(function (m) {
      var s = m.salud, r = m.resumen, q = r.solicitudes;
      var caja = limpiar($("monSalud"));
      [
        ["Estado del sistema", s.estado === "ok" ? "OK" : "DEGRADADO", s.estado === "ok" ? "mon-ok" : "mon-mal"],
        ["Base de datos", s.bd.estado === "ok" ? s.bd.ms + " ms" : "SIN CONEXIÓN", s.bd.estado === "ok" ? "mon-ok" : "mon-mal"],
        ["Memoria del proceso", s.memoriaMB + " MB", ""],
        ["Tiempo activo", duracion(s.tiempoActivoS), ""],
        ["Errores 5xx", String(q.errores5xx), q.errores5xx ? "mon-mal" : "mon-ok"],
        ["Versión", "v" + s.version, ""]
      ].forEach(function (t) {
        caja.appendChild(el("div", { class: "card " + t[2] }, [el("small", { texto: t[0] }), el("b", { texto: t[1] })]));
      });

      var sol = limpiar($("monSolicitudes"));
      [["Solicitudes atendidas", q.total], ["Rechazadas (4xx)", q.rechazadas4xx], ["Errores del servidor (5xx)", q.errores5xx],
       ["Tiempo promedio", q.promedioMs + " ms"], ["Percentil 95", q.p95Ms + " ms"], ["Máximo", q.maximoMs + " ms"],
       ["Contando desde", r.desde]].forEach(function (f) { sol.appendChild(fila([f[0], String(f[1])])); });

      var niv = limpiar($("monNiveles"));
      [["INFO", r.eventosPorNivel.INFO], ["WARN", r.eventosPorNivel.WARN], ["ERROR", r.eventosPorNivel.ERROR],
       ["Entorno", m.entorno.modo + " · " + m.entorno.plataforma], ["Node.js", m.entorno.node],
       ["Archivos", m.entorno.almacenamiento === "bd" ? "MySQL (cifrados)" : "Disco (cifrados)"],
       ["HTTPS", m.entorno.https ? "Activo" : "No"]].forEach(function (f) { niv.appendChild(fila([f[0], String(f[1])])); });

      var tbody = limpiar($("monEventos"));
      if (!m.eventos.length) vacio(tbody, 4, "Sin eventos en memoria.");
      m.eventos.forEach(function (e) {
        tbody.appendChild(fila([e.fecha.replace("T", " ").slice(0, 19), el("span", { class: "mon-nivel n-" + e.nivel, texto: e.nivel }), e.mensaje, detalleEvento(e)]));
      });
      $("monActualizado").textContent = "Actualizado " + new Date().toLocaleTimeString() + " · se refresca cada 15 s";
    }).catch(function (error) {
      clearInterval(temporizadorMonitoreo);
      manejarError(error);
    });
  }

  $("monRefrescar").onclick = cargarMonitoreo;
  $("monNivel").onchange = cargarMonitoreo;

  api("/api/admin/me").then(entrar).catch(function () {});
})();
