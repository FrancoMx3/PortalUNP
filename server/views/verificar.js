(function () {
  "use strict";
  var caja = document.getElementById("resultado");
  var parametros = new URLSearchParams(location.search);

  function linea(etiqueta, valor) {
    var fila = document.createElement("div");
    var b = document.createElement("b");
    var span = document.createElement("span");
    b.textContent = etiqueta;
    span.textContent = valor == null || valor === "" ? "—" : String(valor);
    fila.appendChild(b);
    fila.appendChild(span);
    return [b, span];
  }

  function mostrar(datos) {
    caja.textContent = "";
    var estado = document.createElement("span");
    estado.className = "chip " + (datos.valido ? "c-Aprobado" : "c-Observado");
    estado.textContent = datos.valido ? "Ticket válido" : "Ticket no válido";
    caja.appendChild(estado);
    if (!datos.valido) {
      var motivo = document.createElement("p");
      motivo.textContent = datos.motivo;
      caja.appendChild(motivo);
      return;
    }
    var kv = document.createElement("div");
    kv.className = "adm-kv";
    kv.style.marginTop = "12px";
    [
      ["Código", datos.codigo], ["Postulante", datos.postulante], ["DNI", datos.dni], ["Escuela", datos.escuela],
      ["Área", datos.area], ["Turno", datos.turno + " · " + datos.fechaExamen + " " + datos.horaInicio],
      ["Pabellón", datos.pabellon], ["Aula y asiento", datos.aula + " · asiento " + datos.asiento], ["Puerta", datos.puerta]
    ].forEach(function (par) {
      linea(par[0], par[1]).forEach(function (n) { kv.appendChild(n); });
    });
    caja.appendChild(kv);
  }

  fetch("/api/verificar?" + new URLSearchParams({ c: parametros.get("c") || "", f: parametros.get("f") || "" }).toString())
    .then(function (r) { return r.json(); })
    .then(mostrar)
    .catch(function () { mostrar({ valido: false, motivo: "No se pudo conectar con el servidor." }); });
})();
