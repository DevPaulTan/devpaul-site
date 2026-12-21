// Arcanomicon, browser build: lets the game run when index.html is opened straight from its
// folder (a file:// page), with no web server. Such a page may not fetch() the files beside it
// (Chrome: "Failed to fetch"), but it may load scripts from there. So build.ps1 also packs the
// game's files into scripts (*.b64.js, base64), and this points the engine's fetch() and its
// audio worklets at those. Served from a web server (itch.io, Play in browser.bat) it does nothing.
// index.html loads it in <head>, before index.js (the export preset's html/head_include).
(function () {
	'use strict';
	if (location.protocol !== 'file:') {
		return;
	}
	const files = {};
	// called by the *.b64.js scripts: one packed file each
	window.ARC_FILE = function (name, type, b64) {
		files[name] = { type: type, b64: b64, data: null };
	};

	const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	const T = new Uint8Array(128);
	for (let i = 0; i < 64; i++) {
		T[A.charCodeAt(i)] = i;
	}
	function decode(s) {
		let n = s.length;
		while (n > 0 && s.charCodeAt(n - 1) === 61) { // '=' padding
			n--;
		}
		const out = new Uint8Array(Math.floor(n * 3 / 4));
		let o = 0;
		let i = 0;
		for (; i + 4 <= n; i += 4) {
			const v = (T[s.charCodeAt(i)] << 18) | (T[s.charCodeAt(i + 1)] << 12) | (T[s.charCodeAt(i + 2)] << 6) | T[s.charCodeAt(i + 3)];
			out[o++] = v >> 16;
			out[o++] = (v >> 8) & 255;
			out[o++] = v & 255;
		}
		if (n - i >= 2) {
			const v = (T[s.charCodeAt(i)] << 18) | (T[s.charCodeAt(i + 1)] << 12) | (n - i === 3 ? T[s.charCodeAt(i + 2)] << 6 : 0);
			out[o++] = v >> 16;
			if (n - i === 3) {
				out[o++] = (v >> 8) & 255;
			}
		}
		return out;
	}
	function bytes(f) {
		if (f.data === null) {
			f.data = decode(f.b64);
			if (f.type !== 'text/javascript') {
				f.b64 = null; // the big ones: keep only the bytes
			}
		}
		return f.data;
	}
	function find(url) {
		const name = String(url).split(/[?#]/)[0].split('/').pop();
		return Object.prototype.hasOwnProperty.call(files, name) ? files[name] : null;
	}

	const fetch0 = window.fetch;
	window.fetch = function (input, init) {
		const f = find(typeof input === 'string' ? input : (input && input.url) || '');
		if (f === null) {
			return fetch0.call(window, input, init);
		}
		const b = bytes(f);
		return Promise.resolve(new Response(b, {
			status: 200,
			headers: { 'Content-Type': f.type, 'Content-Length': String(b.length) },
		}));
	};

	// the sound runs in audio worklets, which load as modules: give them the packed text as a
	// blob: URL, or failing that a data: URL
	if (window.AudioWorklet) {
		const add0 = AudioWorklet.prototype.addModule;
		AudioWorklet.prototype.addModule = function (url, options) {
			const f = find(url);
			if (f === null) {
				return add0.call(this, url, options);
			}
			const self = this;
			const blob = URL.createObjectURL(new Blob([bytes(f)], { type: 'text/javascript' }));
			return add0.call(this, blob, options).catch(function () {
				return add0.call(self, 'data:text/javascript;base64,' + f.b64, options);
			});
		};
	}

	for (const s of ['index.wasm', 'index.pck', 'index.worklets']) {
		document.write('<script src="' + s + '.b64.js"></' + 'script>');
	}
}());
