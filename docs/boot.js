(() => {
  'use strict';
  const book = document.getElementById('book');
  if (window.top !== window.self) {
    book.textContent = 'dorin은 별도 탭에서 열어 주세요.';
    return;
  }
  const design = new URLSearchParams(location.search).get('design');
  const sheet = ['book', 'post', 'night'].includes(design) ? 'editions' : 'gallery';
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = './' + sheet + '.css?v=album61';
  document.head.appendChild(style);

  // Preserve the original runtime order, including the preview layout before the journal.
  const scripts = ['./qr.js', './frames.js?v=album61', './air.js', './world.js?v=album61',
    './' + sheet + '.js?v=album61', './motion.js?v=album61', './sync.js?v=album61', './journal.js?v=album61'];
  function loadNext() {
    if (!scripts.length) return;
    const script = document.createElement('script');
    script.src = scripts.shift();
    script.onload = loadNext;
    script.onerror = () => {
      book.textContent = '페이지를 불러오지 못했어요. 새로고침해 주세요.';
    };
    document.head.appendChild(script);
  }
  loadNext();
})();
