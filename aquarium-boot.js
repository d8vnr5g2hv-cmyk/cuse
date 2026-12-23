// 読み込みに失敗したときだけ、お知らせを出す
setTimeout(() => { if (!document.body.classList.contains('ready')) document.getElementById('err').style.display = 'grid'; }, 15000);
