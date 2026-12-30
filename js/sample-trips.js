// Default route data. Each entry is a stop; `mode` = how you travelled TO this stop from the previous one.
// `date` (YYYY-MM-DD) is optional. Without dates, stops play in the order listed here.
// Coordinates are city centres (approximate).
(function () {
  const P = {
    bangkok: { city: 'Bangkok', country: 'Thailand', lat: 13.7563, lng: 100.5018 },
    chiangMai: { city: 'Chiang Mai', country: 'Thailand', lat: 18.7883, lng: 98.9853 },
    kunming: { city: 'Kunming', country: 'China', lat: 25.0389, lng: 102.7183 },
    dali: { city: 'Dali', country: 'China', lat: 25.6065, lng: 100.2676 },
    lijiang: { city: 'Lijiang', country: 'China', lat: 26.8721, lng: 100.2299 },
    chongqing: { city: 'Chongqing', country: 'China', lat: 29.563, lng: 106.5516 },
    chengdu: { city: 'Chengdu', country: 'China', lat: 30.5728, lng: 104.0668 },
    beijing: { city: 'Beijing', country: 'China', lat: 39.9042, lng: 116.4074 },
    tianjin: { city: 'Tianjin', country: 'China', lat: 39.3434, lng: 117.3616 },
    qingdao: { city: 'Qingdao', country: 'China', lat: 36.0671, lng: 120.3826 },
    weihai: { city: 'Weihai', country: 'China', lat: 37.5131, lng: 122.1204 },
    yantai: { city: 'Yantai', country: 'China', lat: 37.4638, lng: 121.4479 },
  };

  const stop = (place, mode) => ({ ...P[place], date: '', mode: mode || '', note: '' });

  window.SAMPLE_TRIPS = [
    stop('bangkok'),
    stop('kunming', 'plane'), // 1
    stop('dali', 'hsr'), // 2
    stop('lijiang', 'hsr'), // 3
    stop('kunming', 'hsr'), // 4
    stop('chongqing', 'plane'), // 5
    stop('chengdu', 'hsr'), // 6
    stop('bangkok', 'plane'), // 7
    stop('beijing', 'plane'), // 8
    stop('tianjin', 'hsr'), // 9
    stop('beijing', 'hsr'), // 10
    stop('bangkok', 'plane'), // 11
    stop('chiangMai', 'van'), // 12
    stop('bangkok', 'van'), // 13
    stop('chengdu', 'plane'), // 14
    stop('chongqing', 'hsr'), // 15
    stop('kunming', 'plane'), // 16
    stop('bangkok', 'plane'), // 17
    stop('qingdao', 'plane'), // 18
    stop('weihai', 'hsr'), // 19
    stop('yantai', 'hsr'), // 20
    stop('qingdao', 'hsr'), // 21
    stop('bangkok', 'plane'), // 22
  ];
})();
