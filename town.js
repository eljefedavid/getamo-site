// The town takes turns showing what each Amo opens, until someone taps one. Also the page's pause button.
{
const town = document.getElementById('town'), all = [...town.querySelectorAll('button')], stop = document.getElementById('stop');
let at = 0, still = matchMedia('(prefers-reduced-motion:reduce)').matches, picked = false;
const show = i => { at = i; all.forEach((b, n) => b.setAttribute('aria-pressed', n === i)); };
all.forEach((b, i) => { b.onclick = () => { picked = true; show(i); const li = b.parentElement; town.scrollTo({ left: li.offsetLeft - (town.clientWidth - li.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' }); }; });
setInterval(() => { if (!still && !picked && !document.hidden) show((at + 1) % all.length); }, 2600);
stop.onclick = () => { still = !still; stop.setAttribute('aria-pressed', still); document.documentElement.classList.toggle('still', still); stop.querySelector('path').setAttribute('d', still ? 'M7 4l13 8-13 8z' : 'M6 4h4v16H6zM14 4h4v16h-4z'); };
}
