// Fuentes RSS que consulta Redly. Añade/quita las que quieras.
// `category` se usa en la landing para agrupar los periódicos.
// `paywall: true` = medio con muro de pago: sus titulares cuentan para elegir
// y comparar noticias, pero nunca se enlaza a ellos.
module.exports = [
  // Prensa generalista española
  { name: "El País", category: "España", url: "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada", paywall: true },
  { name: "El Mundo", category: "España", url: "https://e00-elmundo.uecdn.es/elmundo/rss/portada.xml" },
  { name: "ABC", category: "España", url: "https://www.abc.es/rss/2.0/portada/", paywall: true },
  { name: "La Vanguardia", category: "España", url: "https://www.lavanguardia.com/rss/home.xml" },
  { name: "20minutos", category: "España", url: "https://www.20minutos.es/rss/" },
  { name: "elDiario.es", category: "España", url: "https://www.eldiario.es/rss/" },
  { name: "El Confidencial", category: "España", url: "https://rss.elconfidencial.com/espana/" },
  { name: "El Español", category: "España", url: "https://www.elespanol.com/rss/", paywall: true },
  { name: "RTVE", category: "España", url: "https://api2.rtve.es/rss/temas_noticias.xml" },
  { name: "Europa Press", category: "España", url: "https://www.europapress.es/rss/rss.aspx" },

  // Economía
  { name: "Expansión", category: "Economía", url: "https://e00-expansion.uecdn.es/rss/portada.xml", paywall: true },
  { name: "Cinco Días", category: "Economía", url: "https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/portada", paywall: true },

  // Tecnología
  { name: "Xataka", category: "Tecnología", url: "https://www.xataka.com/index.xml" },
  { name: "Genbeta", category: "Tecnología", url: "https://www.genbeta.com/index.xml" },
  { name: "Hipertextual", category: "Tecnología", url: "https://hipertextual.com/feed" },
  { name: "El País Tecnología", category: "Tecnología", url: "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/tecnologia/portada", paywall: true },

  // Deportes
  { name: "Marca", category: "Deportes", url: "https://e00-marca.uecdn.es/rss/portada.xml" },
  { name: "Mundo Deportivo", category: "Deportes", url: "https://www.mundodeportivo.com/rss/home.xml" },
  { name: "El País Deportes", category: "Deportes", url: "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/deportes/portada", paywall: true },

  // Internacional
  { name: "El País Internacional", category: "Internacional", url: "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada", paywall: true },
  { name: "BBC Mundo", category: "Internacional", url: "https://feeds.bbci.co.uk/mundo/rss.xml" },
  { name: "France 24", category: "Internacional", url: "https://www.france24.com/es/rss" },
  { name: "DW Español", category: "Internacional", url: "https://rss.dw.com/xml/rss-sp-all" },
  { name: "The Guardian", category: "Internacional", url: "https://www.theguardian.com/world/rss" },
  { name: "The New York Times", category: "Internacional", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", paywall: true },
];
