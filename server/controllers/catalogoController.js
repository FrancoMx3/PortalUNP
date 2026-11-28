function crearControladorCatalogo(catalogoService) {
  return {
    obtenerCatalogo: async (req, res) => {
      res.set('Cache-Control', 'public, max-age=300');
      res.json(await catalogoService.obtenerCatalogo());
    }
  };
}

module.exports = crearControladorCatalogo;
