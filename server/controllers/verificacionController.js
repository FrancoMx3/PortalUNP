function crearControladorVerificacion(ticketService) {
  return {
    verificar: async (req, res) => {
      res.json(await ticketService.verificar(req.query.c, req.query.f));
    }
  };
}

module.exports = crearControladorVerificacion;
