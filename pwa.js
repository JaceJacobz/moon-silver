if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){})});
addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwaPrompt=e;var b=document.getElementById('setInstall');if(b)b.style.display=''});
addEventListener('appinstalled',function(){window.__pwaPrompt=null;var b=document.getElementById('setInstall');if(b)b.style.display='none'});
