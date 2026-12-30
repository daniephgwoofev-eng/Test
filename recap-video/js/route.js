// Route definition. Edit this file to change the recap.
// Each leg: [from place id, to place id, mode]. Modes: plane | hsr | van
(function (root) {
  const ROUTE = {
    title: 'My 2026 Travel Recap',
    places: {
      bangkok: { name: 'Bangkok', country: 'Thailand', lat: 13.7563, lng: 100.5018 },
      chiangmai: { name: 'Chiang Mai', country: 'Thailand', lat: 18.7883, lng: 98.9853 },
      kunming: { name: 'Kunming', country: 'China', lat: 25.0389, lng: 102.7183 },
      dali: { name: 'Dali', country: 'China', lat: 25.6065, lng: 100.2676 },
      lijiang: { name: 'Lijiang', country: 'China', lat: 26.8721, lng: 100.2299 },
      chongqing: { name: 'Chongqing', country: 'China', lat: 29.563, lng: 106.5516 },
      chengdu: { name: 'Chengdu', country: 'China', lat: 30.5728, lng: 104.0668 },
      beijing: { name: 'Beijing', country: 'China', lat: 39.9042, lng: 116.4074 },
      tianjin: { name: 'Tianjin', country: 'China', lat: 39.3434, lng: 117.3616 },
      qingdao: { name: 'Qingdao', country: 'China', lat: 36.0671, lng: 120.3826 },
      weihai: { name: 'Weihai', country: 'China', lat: 37.5131, lng: 122.1204 },
      yantai: { name: 'Yantai', country: 'China', lat: 37.4638, lng: 121.4479 },
    },
    legs: [
      ['bangkok', 'kunming', 'plane'],
      ['kunming', 'dali', 'hsr'],
      ['dali', 'lijiang', 'hsr'],
      ['lijiang', 'kunming', 'hsr'],
      ['kunming', 'chongqing', 'plane'],
      ['chongqing', 'chengdu', 'hsr'],
      ['chengdu', 'bangkok', 'plane'],
      ['bangkok', 'beijing', 'plane'],
      ['beijing', 'tianjin', 'hsr'],
      ['tianjin', 'beijing', 'hsr'],
      ['beijing', 'bangkok', 'plane'],
      ['bangkok', 'chiangmai', 'van'],
      ['chiangmai', 'bangkok', 'van'],
      ['bangkok', 'chengdu', 'plane'],
      ['chengdu', 'chongqing', 'hsr'],
      ['chongqing', 'kunming', 'plane'],
      ['kunming', 'bangkok', 'plane'],
      ['bangkok', 'qingdao', 'plane'],
      ['qingdao', 'weihai', 'hsr'],
      ['weihai', 'yantai', 'hsr'],
      ['yantai', 'qingdao', 'hsr'],
      ['qingdao', 'bangkok', 'plane'],
    ],
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ROUTE;
  else root.RECAP_ROUTE = ROUTE;
})(typeof window !== 'undefined' ? window : globalThis);
