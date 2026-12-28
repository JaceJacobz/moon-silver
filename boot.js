/* Starts the game. It prefers the engine files saved next to the game (lib/), and falls back to the public CDN. */
(function(){
  var cdn={'three':'https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js','three/addons/':'https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/'};
  var local={'three':'./lib/three/build/three.module.js','three/addons/':'./lib/three/examples/jsm/'};
  function go(map){
    var s=document.createElement('script');s.type='importmap';s.textContent=JSON.stringify({imports:map});document.head.appendChild(s);
    var m=document.createElement('script');m.type='module';m.src='main.js';document.head.appendChild(m);
  }
  fetch(local.three).then(function(r){
    var ok=r.ok&&/javascript/.test(r.headers.get('content-type')||'');
    go(ok?local:cdn);
  }).catch(function(){go(cdn)});
})();
