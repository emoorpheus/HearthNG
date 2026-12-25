/* Minimal ES5 polyfills for Chromium 38 (webOS 3.x), replacing core-js-bundle. Feature-guarded so native APIs win. */
(function () {
	var toStr = Object.prototype.toString;
	var def = function (obj, key, val) {
		try {
			Object.defineProperty(obj, key, {value: val, writable: true, configurable: true, enumerable: false});
		} catch (e) {
			obj[key] = val;
		}
	};
	var toObject = function (val) {
		if (val === null || val === undefined) throw new TypeError('Cannot convert undefined or null to object');
		return Object(val);
	};
	var toInteger = function (val) {
		var n = Number(val);
		if (isNaN(n) || n === 0) return 0;
		if (!isFinite(n)) return n;
		return (n < 0 ? -1 : 1) * Math.floor(Math.abs(n));
	};
	var toLength = function (val) {
		var n = toInteger(val);
		if (n <= 0) return 0;
		return n > 9007199254740991 ? 9007199254740991 : n;
	};
	var assertNotRegExp = function (val, method) {
		if (toStr.call(val) === '[object RegExp]') throw new TypeError('First argument to String.prototype.' + method + ' must not be a regular expression');
	};

	if (!Object.assign) {
		def(Object, 'assign', function (target) {
			var to = toObject(target);
			for (var i = 1; i < arguments.length; i++) {
				var next = arguments[i];
				if (next === null || next === undefined) continue;
				var src = Object(next);
				var keys = Object.keys(src);
				for (var j = 0; j < keys.length; j++) to[keys[j]] = src[keys[j]];
				if (Object.getOwnPropertySymbols) {
					var syms = Object.getOwnPropertySymbols(src);
					for (var k = 0; k < syms.length; k++) {
						var desc = Object.getOwnPropertyDescriptor(src, syms[k]);
						if (desc && desc.enumerable) to[syms[k]] = src[syms[k]];
					}
				}
			}
			return to;
		});
	}

	if (!Object.values) {
		def(Object, 'values', function (obj) {
			var src = toObject(obj);
			var keys = Object.keys(src);
			var out = new Array(keys.length);
			for (var i = 0; i < keys.length; i++) out[i] = src[keys[i]];
			return out;
		});
	}

	if (!Object.entries) {
		def(Object, 'entries', function (obj) {
			var src = toObject(obj);
			var keys = Object.keys(src);
			var out = new Array(keys.length);
			for (var i = 0; i < keys.length; i++) out[i] = [keys[i], src[keys[i]]];
			return out;
		});
	}

	if (!Object.getOwnPropertyDescriptors) {
		def(Object, 'getOwnPropertyDescriptors', function (obj) {
			var src = toObject(obj);
			var res = {};
			var keys = Object.getOwnPropertyNames(src);
			if (Object.getOwnPropertySymbols) keys = keys.concat(Object.getOwnPropertySymbols(src));
			for (var i = 0; i < keys.length; i++) {
				var d = Object.getOwnPropertyDescriptor(src, keys[i]);
				if (d) res[keys[i]] = d;
			}
			return res;
		});
	}

	if (!Array.from) {
		def(Array, 'from', function (items, mapFn, thisArg) {
			var src = toObject(items);
			if (mapFn !== undefined && typeof mapFn !== 'function') throw new TypeError('Array.from: mapFn must be a function');
			var iterFn = (typeof Symbol === 'function' && Symbol.iterator) ? src[Symbol.iterator] : null;
			var out = [];
			var i = 0;
			if (typeof iterFn === 'function') {
				var iter = iterFn.call(src);
				var step;
				while (!(step = iter.next()).done) {
					out.push(mapFn ? mapFn.call(thisArg, step.value, i) : step.value);
					i++;
				}
				return out;
			}
			var len = toLength(src.length);
			out = new Array(len);
			for (i = 0; i < len; i++) {
				var v = src[i];
				out[i] = mapFn ? mapFn.call(thisArg, v, i) : v;
			}
			return out;
		});
	}

	if (!Array.prototype.find) {
		def(Array.prototype, 'find', function (pred, thisArg) {
			var o = toObject(this);
			if (typeof pred !== 'function') throw new TypeError('predicate must be a function');
			var len = toLength(o.length);
			for (var i = 0; i < len; i++) {
				var v = o[i];
				if (pred.call(thisArg, v, i, o)) return v;
			}
			return undefined;
		});
	}

	if (!Array.prototype.findIndex) {
		def(Array.prototype, 'findIndex', function (pred, thisArg) {
			var o = toObject(this);
			if (typeof pred !== 'function') throw new TypeError('predicate must be a function');
			var len = toLength(o.length);
			for (var i = 0; i < len; i++) {
				if (pred.call(thisArg, o[i], i, o)) return i;
			}
			return -1;
		});
	}

	if (!Array.prototype.includes) {
		def(Array.prototype, 'includes', function (search, fromIndex) {
			var o = toObject(this);
			var len = toLength(o.length);
			if (len === 0) return false;
			var n = toInteger(fromIndex);
			var k = n >= 0 ? n : Math.max(len + n, 0);
			while (k < len) {
				var cur = o[k];
				if (cur === search || (cur !== cur && search !== search)) return true;
				k++;
			}
			return false;
		});
	}

	if (!Array.prototype.fill) {
		def(Array.prototype, 'fill', function (value, start, end) {
			var o = toObject(this);
			var len = toLength(o.length);
			var s = toInteger(start);
			var k = s < 0 ? Math.max(len + s, 0) : Math.min(s, len);
			var e = end === undefined ? len : toInteger(end);
			var fin = e < 0 ? Math.max(len + e, 0) : Math.min(e, len);
			while (k < fin) {
				o[k] = value;
				k++;
			}
			return o;
		});
	}

	if (!String.prototype.startsWith) {
		def(String.prototype, 'startsWith', function (search, position) {
			if (this === null || this === undefined) throw new TypeError('String.prototype.startsWith called on null or undefined');
			assertNotRegExp(search, 'startsWith');
			var s = String(this);
			var needle = String(search);
			var pos = Math.min(Math.max(toInteger(position), 0), s.length);
			return s.slice(pos, pos + needle.length) === needle;
		});
	}

	if (!String.prototype.endsWith) {
		def(String.prototype, 'endsWith', function (search, endPosition) {
			if (this === null || this === undefined) throw new TypeError('String.prototype.endsWith called on null or undefined');
			assertNotRegExp(search, 'endsWith');
			var s = String(this);
			var needle = String(search);
			var len = s.length;
			var end = endPosition === undefined ? len : Math.min(Math.max(toInteger(endPosition), 0), len);
			var start = end - needle.length;
			return start >= 0 && s.slice(start, end) === needle;
		});
	}

	if (!String.prototype.includes) {
		def(String.prototype, 'includes', function (search, position) {
			if (this === null || this === undefined) throw new TypeError('String.prototype.includes called on null or undefined');
			assertNotRegExp(search, 'includes');
			var s = String(this);
			var pos = Math.min(Math.max(toInteger(position), 0), s.length);
			return s.indexOf(String(search), pos) !== -1;
		});
	}

	if (!String.prototype.repeat) {
		def(String.prototype, 'repeat', function (count) {
			if (this === null || this === undefined) throw new TypeError('String.prototype.repeat called on null or undefined');
			var s = String(this);
			var n = toInteger(count);
			if (n < 0 || !isFinite(n)) throw new RangeError('Invalid count value');
			var res = '';
			while (n > 0) {
				if (n % 2 === 1) res += s;
				n = Math.floor(n / 2);
				if (n > 0) s += s;
			}
			return res;
		});
	}

	var makePad = function (str, targetLength, padString) {
		var len = toLength(targetLength);
		if (len <= str.length) return '';
		var pad = padString === undefined ? ' ' : String(padString);
		if (!pad.length) return '';
		var need = len - str.length;
		if (pad.length < need) pad = pad.repeat(Math.ceil(need / pad.length));
		return pad.slice(0, need);
	};

	if (!String.prototype.padStart) {
		def(String.prototype, 'padStart', function (targetLength, padString) {
			if (this === null || this === undefined) throw new TypeError('String.prototype.padStart called on null or undefined');
			var s = String(this);
			return makePad(s, targetLength, padString) + s;
		});
	}

	if (!String.prototype.padEnd) {
		def(String.prototype, 'padEnd', function (targetLength, padString) {
			if (this === null || this === undefined) throw new TypeError('String.prototype.padEnd called on null or undefined');
			var s = String(this);
			return s + makePad(s, targetLength, padString);
		});
	}

	if (!Number.isNaN) {
		def(Number, 'isNaN', function (v) { return typeof v === 'number' && v !== v; });
	}

	if (!Number.isFinite) {
		def(Number, 'isFinite', function (v) { return typeof v === 'number' && isFinite(v); });
	}

	if (!Number.isInteger) {
		def(Number, 'isInteger', function (v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; });
	}

	if (!Math.trunc) {
		def(Math, 'trunc', function (v) {
			var n = Number(v);
			if (isNaN(n) || !isFinite(n) || n === 0) return n;
			return n < 0 ? Math.ceil(n) : Math.floor(n);
		});
	}

	if (!Math.sign) {
		def(Math, 'sign', function (v) {
			var n = Number(v);
			if (n === 0 || isNaN(n)) return n;
			return n > 0 ? 1 : -1;
		});
	}

	if (typeof Promise === 'function' && !Promise.prototype['finally']) {
		def(Promise.prototype, 'finally', function (callback) {
			var P = this && this.constructor;
			if (typeof P !== 'function') P = Promise;
			var isFn = typeof callback === 'function';
			return this.then(
				isFn ? function (value) { return P.resolve(callback()).then(function () { return value; }); } : callback,
				isFn ? function (reason) { return P.resolve(callback()).then(function () { throw reason; }); } : callback
			);
		});
	}

	if (typeof Element !== 'undefined') {
		if (!Element.prototype.matches) {
			def(Element.prototype, 'matches',
				Element.prototype.webkitMatchesSelector ||
				Element.prototype.msMatchesSelector ||
				Element.prototype.mozMatchesSelector ||
				Element.prototype.oMatchesSelector ||
				function (sel) {
					var scope = this.document || this.ownerDocument || this.parentNode;
					if (!scope || !scope.querySelectorAll) return false;
					var list = scope.querySelectorAll(sel);
					var i = list.length;
					while (--i >= 0 && list[i] !== this) {}
					return i > -1;
				}
			);
		}
		if (!Element.prototype.closest) {
			def(Element.prototype, 'closest', function (sel) {
				var el = this;
				while (el && el.nodeType === 1) {
					if (el.matches(sel)) return el;
					el = el.parentElement || el.parentNode;
				}
				return null;
			});
		}
	}

})();
