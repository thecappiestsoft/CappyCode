/* ===== CappyC++: emiter – elementy pliku C++ (ctrans.js) -> tokeny CappySharp =====
   Ciała funkcji są tłumaczone instrukcja po instrukcji (deklaracje zmiennych, for zakresowy, case, try/catch, makra
   GoogleTest), a wyrażenia token po tokenie (std::, ::, ->, rzutowania, lambdy, listy {…}, tymczasowe obiekty Typ(…)). */
(function (G) {
'use strict';
const CS = G.CS;
const C = CS.cpp;
const { isT, isId, word, op, idt, parseType, typeStart, declHead, splitArgs, closeP, GT_ASSERT } = C;
const cerr = CS.cppErr;
const DROPNS = new Set(['std', 'testing', 'Microsoft', 'VisualStudio', 'CppUnitTestFramework']);
const LIMITS = { INT_MAX: ['int', 'MaxValue'], INT_MIN: ['int', 'MinValue'], LLONG_MAX: ['long', 'MaxValue'], LLONG_MIN: ['long', 'MinValue'], UINT_MAX: ['uint', 'MaxValue'], DBL_MAX: ['double', 'MaxValue'], SIZE_MAX: ['ulong', 'MaxValue'] };

function Emitter(T, file, ctx, src) {
  const out = [];
  const E = (...ts) => { for (const t of ts) out.push(t); };
  const W = (t, v) => word(t, v); const O = (t, v) => op(t, v); const ID = (t, v) => idt(t, v);
  const str = (t, v) => ({ t: 'str', v, line: t.line, col: t.col, eline: t.eline, ecol: t.ecol, file });
  const num = (t, v) => ({ t: 'num', v: { v, k: 'int', raw: String(v) }, line: t.line, col: t.col, file });
  const fail = (code, msg, t) => { throw cerr(code, msg, t, file); };
  const close = (k, o, c) => { let d = 0; for (let j = k; j < T.length; j++) { if (isT(T[j], o)) d++; else if (isT(T[j], c)) { d--; if (!d) return j; } if (T[j].t === 'eof') break; } fail('C1075', `'${o}': no matching token found`, T[k]); };
  // koniec wyrażenia/instrukcji: pierwszy z tokenów `stops` na poziomie 0 nawiasów
  const endAt = (k, stops, lim) => { let d = 0; for (let j = k; j < (lim || T.length); j++) { const t = T[j]; if (t.t === 'eof') break; if (!d && (t.t === 'op' || t.t === 'kw') && stops.includes(t.v)) return j; if (isT(t, '(') || isT(t, '[') || isT(t, '{')) d++; else if (isT(t, ')') || isT(t, ']') || isT(t, '}')) { if (!d) return j; d--; } } return lim || T.length; };
  const semi = (k) => { const e = endAt(k, [';']); if (!isT(T[e], ';')) { const nt = T[e] || T[T.length - 1]; fail('C2143', `syntax error: missing ';' before '${nt.t === 'eof' ? 'end of file' : nt.v}'`, nt); } return e; };
  const isLine = { lines: null };
  // tekst źródłowy tokenów a..b (jak operator # preprocesora: białe znaki -> jedna spacja)
  function srcText(a, b) {
    if (!isLine.lines) { isLine.lines = String(src).replace(/\r/g, '').split('\n'); }
    const L = isLine.lines; const t0 = T[a], t1 = T[b - 1]; if (!t0 || a >= b) return '';
    let s = '';
    if (t0.line === t1.eline) s = L[t0.line - 1].slice((t0.col0 || t0.col) - 1, t1.ecol - 1);
    else { s = L[t0.line - 1].slice((t0.col0 || t0.col) - 1); for (let n = t0.line; n < t1.eline - 1; n++) s += '\n' + L[n]; s += '\n' + L[t1.eline - 1].slice(0, t1.ecol - 1); }
    // poza literałami: komentarze out, ciągi białych znaków -> spacja
    let r = '', q = null;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) { r += ch; if (ch === '\\') { r += s[++i] || ''; continue; } if (ch === q) q = null; continue; }
      if (ch === '"' || ch === '\'') { q = ch; r += ch; continue; }
      if (ch === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; r += ' '; continue; }
      if (/\s/.test(ch)) { if (!/ $/.test(r)) r += ' '; continue; }
      r += ch;
    }
    return r.trim();
  }

  /* ---------- wyrażenia ---------- */
  const operandEnd = t => t && (t.t === 'id' || t.t === 'num' || t.t === 'str' || t.t === 'chr' || (t.t === 'op' && (t.v === ')' || t.v === ']')) || (t.t === 'kw' && ['this', 'true', 'false', 'null', 'string', 'int', 'double', 'char', 'bool', 'float', 'long'].includes(t.v)));
  function xexpr(a, b) {
    for (let k = a; k < b;) k = xtok(k, b);
  }
  function xtok(k, b) {
    const t = T[k]; const prev = out[out.length - 1];
    const afterDot = isT(prev, '.');
    if (isId(t) && DROPNS.has(t.v) && isT(T[k + 1], '::')) return k + 2;
    if (isT(t, '::')) { if (!operandEnd(prev)) return k + 1; E(O(t, '.')); return k + 1; }
    if (isT(t, '->')) { E(O(t, '.')); return k + 1; }
    if (isT(t, 'nullptr') || isId(t, 'NULL')) { E(W(t, 'null')); return k + 1; }
    if (isId(t) && LIMITS[t.v] && !afterDot) { E(W(t, LIMITS[t.v][0]), O(t, '.'), ID(t, LIMITS[t.v][1])); return k + 1; }
    if (isT(t, 'static_cast') || isT(t, 'dynamic_cast') || isT(t, 'reinterpret_cast') || isT(t, 'const_cast')) {
      if (!isT(T[k + 1], '<')) fail('C2059', `syntax error: '${T[k + 1].v}'`, T[k + 1]);
      const ty = parseType(T, k + 2, ctx, file); if (!ty || !isT(T[ty.end], '>')) fail('C2059', "syntax error: '>'", T[k + 2]);
      const p = ty.end + 1; if (!isT(T[p], '(')) fail('C2059', `syntax error: '${T[p].v}'`, T[p]);
      const c = close(p, '(', ')');
      E(O(t, '('), O(t, '('), ...ty.toks, O(t, ')'), O(t, '(')); xexpr(p + 1, c); E(O(t, ')'), O(t, ')'));
      return c + 1;
    }
    if (isT(t, 'sizeof')) fail('KAPI', 'CappyC++ does not support sizeof – use .size()', t);
    if (isT(t, 'new') || isT(t, 'delete')) fail('KAPI', `CappyC++ does not support '${t.v}' (pointers) – create objects directly: Klasa obiekt(…);`, t);
    if (isT(t, 'typeid') || isT(t, 'decltype')) fail('KAPI', `CappyC++ does not support '${t.v}'`, t);
    // lambda
    if (isT(t, '[') && !operandEnd(prev)) return lambda(k);
    // *it (iterator), &x (adres – brak wskaźników)
    if (isT(t, '*') && !operandEnd(prev) && !isT(prev, '.')) { const j = postfixEnd(k + 1, b); E(ID(t, '__C'), O(t, '.'), ID(t, 'deref'), O(t, '(')); xexpr(k + 1, j); E(O(t, ')')); return j; }
    if (isT(t, '&') && !operandEnd(prev)) fail('KAPI', 'CappyC++ does not support pointers (&x – address of) – pass the variable by reference (Typ& x)', t);
    // lista {…} jako argument / wartość
    if (isT(t, '{') && !operandEnd(prev)) { const c = close(k, '{', '}'); E(ID(t, '__C'), O(t, '.'), ID(t, 'brace')); braceArgs(k, c); return c + 1; }
    // get<0>(krotka)
    if (isId(t, 'get') && isT(T[k + 1], '<') && T[k + 2] && T[k + 2].t === 'num' && isT(T[k + 3], '>') && isT(T[k + 4], '(') && !afterDot) {
      const c = close(k + 4, '(', ')'); E(ID(t, '__C'), O(t, '.'), ID(t, 'get'), O(t, '('), T[k + 2], O(t, ',')); xexpr(k + 5, c); E(O(t, ')')); return c + 1;
    }
    // numeric_limits<int>::max()
    if (isId(t, 'numeric_limits') && isT(T[k + 1], '<')) {
      const ty = parseType(T, k + 2, ctx, file); const e = ty.end; if (!isT(T[e], '>') || !isT(T[e + 1], '::')) fail('C2059', "syntax error: 'numeric_limits'", t);
      const fn = T[e + 2].v; const c = close(e + 3, '(', ')');
      E(...ty.toks, O(t, '.'), ID(t, fn === 'max' ? 'MaxValue' : fn === 'lowest' ? 'MinValue' : fn === 'min' && ty.base !== 'double' && ty.base !== 'float' ? 'MinValue' : fn === 'min' ? 'Epsilon' : 'Epsilon'));
      return c + 1;
    }
    // typ w wyrażeniu: rzutowanie int(x), obiekt tymczasowy Klasa(…) / Klasa{…}, dostęp statyczny Klasa::x
    if (!afterDot && typeStart(T, k, ctx) && !isT(t, 'const') && !(isT(t, 'auto'))) {
      const ty = parseType(T, k, ctx, file);
      const nt = T[ty.end];
      if (isT(nt, '::')) {
        const base = ctx.curCls && ctx.baseOf(ctx.curCls, ty.base);
        if (base && ctx.inMethod) { E(W(t, 'base'), O(nt, '.')); return ty.end + 1; }
        E(...ty.toks.filter(x => !isT(x, '<') || true)); E(O(nt, '.')); return ty.end + 1;
      }
      if (isT(nt, '(') || isT(nt, '{')) {
        const c = close(ty.end, nt.v, nt.v === '(' ? ')' : '}');
        if (ty.prim && nt.v === '(') { E(O(t, '('), O(t, '('), ...ty.toks, O(t, ')'), O(t, '(')); xexpr(ty.end + 1, c); E(O(t, ')'), O(t, ')')); return c + 1; }
        E(ID(t, '__C'), O(t, '.'), ID(t, nt.v === '(' ? 'make' : 'makeb'), O(t, '<'), ...ty.toks, O(t, '>'));
        if (nt.v === '(') { E(O(nt, '(')); args(ty.end + 1, c); E(O(T[c], ')')); } else braceArgs(ty.end, c);
        return c + 1;
      }
      E(...ty.toks); return ty.end;
    }
    if (isId(t) && isT(T[k + 1], '::') && !afterDot) {
      // Klasa::metoda / Bazowa::metoda (wywołanie wersji z klasy bazowej) / Enum::Wartosc
      const base = ctx.curCls && ctx.baseOf(ctx.curCls, t.v);
      if (base && ctx.inMethod) { E(W(t, 'base'), O(T[k + 1], '.')); return k + 2; }
      E(ID(t, t.v), O(T[k + 1], '.')); return k + 2;
    }
    if (isId(t) && !afterDot && ctx.unscoped[t.v] && !ctx.localNames.has(t.v)) { E(ID(t, ctx.unscoped[t.v]), O(t, '.'), ID(t, t.v)); return k + 1; }
    if (isId(t) && ctx.defs[t.v] && !afterDot) { // #define STALA 10
      const sub = CS.cpp.lexCpp(ctx.defs[t.v].v, file).filter(x => x.t !== 'eof').map(x => Object.assign(x, { line: t.line, col: t.col }));
      const save = T; out.push(...sub); return k + 1;
    }
    if (isT(t, 'throw')) { E(W(t, 'throw')); return k + 1; }
    if (t.t === 'kw') {
      if (isT(t, 'this') || isT(t, 'true') || isT(t, 'false') || isT(t, 'return')) { E(W(t, t.v)); return k + 1; }
      if (isT(t, 'operator')) fail('KAPI', 'CappyC++: call the operator directly (a == b), not operator==(…)', t);
      E(W(t, t.v)); return k + 1;
    }
    if (isId(t)) { E(ID(t, t.v)); return k + 1; }
    if (t.t === 'chr' && t.wide) { E(t); return k + 1; }
    E(t); return k + 1;
  }
  function postfixEnd(j, b) {
    if (isT(T[j], '(')) j = close(j, '(', ')') + 1;
    else if (isT(T[j], '*')) j = postfixEnd(j + 1, b);
    else if (isT(T[j], '++') || isT(T[j], '--')) j = postfixEnd(j + 1, b);
    else { if (isId(T[j], 'std') && isT(T[j + 1], '::')) j += 2; j++; }
    for (;;) {
      if ((isT(T[j], '.') || isT(T[j], '->')) && isId(T[j + 1])) { j += 2; continue; }
      if (isT(T[j], '::') && isId(T[j + 1])) { j += 2; continue; }
      if (isT(T[j], '(')) { j = close(j, '(', ')') + 1; continue; }
      if (isT(T[j], '[')) { j = close(j, '[', ']') + 1; continue; }
      if (isT(T[j], '++') || isT(T[j], '--')) { j++; continue; }
      return Math.min(j, b);
    }
  }
  function args(a, b) { const parts = splitTop(a, b, ','); parts.forEach((p, n) => { if (n) E(O(T[p[0] - 1], ',')); if (isT(T[p[0]], '{')) { const c = close(p[0], '{', '}'); if (c === p[1] - 1) { E(ID(T[p[0]], '__C'), O(T[p[0]], '.'), ID(T[p[0]], 'brace')); braceArgs(p[0], c); return; } } xexpr(p[0], p[1]); }); }
  function braceArgs(k, c) { // {a, b} -> (a, b)
    E(O(T[k], '(')); args(k + 1, c); E(O(T[c], ')'));
  }
  function splitTop(a, b, sep) { const parts = []; let s = a, d = 0; for (let j = a; j < b; j++) { const t = T[j]; if (isT(t, '(') || isT(t, '[') || isT(t, '{')) d++; else if (isT(t, ')') || isT(t, ']') || isT(t, '}')) d--; else if (!d && isT(t, sep)) { parts.push([s, j]); s = j + 1; } } if (b > a) parts.push([s, b]); return parts; }
  function lambda(k) {
    const t = T[k]; const cb = close(k, '[', ']'); let j = cb + 1;
    let ps = null;
    if (isT(T[j], '(')) { const c = close(j, '(', ')'); ps = [j + 1, c]; j = c + 1; }
    while (isId(T[j], 'mutable') || isT(T[j], 'noexcept')) j++;
    if (isT(T[j], '->')) { j++; const ty = parseType(T, j, ctx, file); j = ty.end; }
    if (!isT(T[j], '{')) fail('C2143', "syntax error: missing '{' before lambda body", T[j]);
    const e = close(j, '{', '}');
    const iife = isT(T[e + 1], '(');
    if (iife) E(O(t, '('));
    E(O(t, '('));
    if (ps) params(ps[0], ps[1], true);
    E(O(t, ')'), O(t, '=>'), O(T[j], '{'));
    const save = ctx.inLambda; ctx.inLambda = true; stmts(j + 1, e); ctx.inLambda = save;
    E(O(T[e], '}'));
    if (iife) E(O(T[e], ')'));
    return e + 1;
  }

  /* ---------- parametry ---------- */
  function params(a, b, lambdaP) {
    if (a === b || (isT(T[a], 'void') && b === a + 1)) return;
    const parts = splitTop(a, b, ',');
    let anyAuto = false;
    const ps = parts.map(([s, e], n) => {
      const ty = parseType(T, s, ctx, file); if (!ty) fail('C2061', `syntax error: identifier '${T[s].v}'`, T[s]);
      let j = ty.end; let name = null, nt = T[j];
      if (isId(T[j])) { name = T[j].v; j++; }
      let arr = false; if (isT(T[j], '[')) { arr = true; j = close(j, '[', ']') + 1; }
      let def = null; if (isT(T[j], '=')) def = [j + 1, e];
      if (ty.base === 'var') anyAuto = true;
      return { ty, name: name || '__p' + n, nt: nt || T[s], arr, def, s };
    });
    ps.forEach((p, n) => {
      if (n) E(O(T[p.s], ','));
      if (lambdaP && anyAuto) { E(ID(p.nt, p.name)); return; }
      const strm = ['ostream', 'istream', 'ostringstream', 'istringstream', 'stringstream'].includes(p.ty.base);
      if (p.ty.ref && !p.ty.cref && p.ty.ref !== '&&' && !strm) E(W(p.nt, 'ref'));
      else if (p.ty.cref && !strm && !lambdaP) E(W(p.nt, 'in'));
      E(...p.ty.toks); if (p.arr) E(O(p.nt, '['), O(p.nt, ']'));
      E(ID(p.nt, p.name));
      if (p.def) { E(O(p.nt, '=')); xexpr(p.def[0], p.def[1]); }
    });
  }

  /* ---------- instrukcje ---------- */
  function stmts(a, b) { let k = a; while (k < b) k = stmt(k, b); }
  function block(k) { const c = close(k, '{', '}'); E(O(T[k], '{')); const saveL = new Set(ctx.localNames); stmts(k + 1, c); ctx.localNames = saveL; E(O(T[c], '}')); return c + 1; }
  function sub(k, b) { // instrukcja zagnieżdżona (ciało if/for/while) – zawsze w klamrach, żeby deklaracje miały własny zakres
    if (isT(T[k], '{')) return block(k);
    E(O(T[k], '{')); const e = stmt(k, b); E(O(T[e - 1], '}')); return e;
  }
  function cond(k) { // ( wyrażenie )
    if (!isT(T[k], '(')) fail('C2059', `syntax error: '${T[k].v}'`, T[k]);
    const c = close(k, '(', ')'); E(O(T[k], '(')); xexpr(k + 1, c); E(O(T[c], ')')); return c + 1;
  }
  function stmt(k, b) {
    const t = T[k];
    if (t.t === 'eof') fail('C1075', "'{': no matching token found", t);
    if (isT(t, '{')) return block(k);
    if (isT(t, ';')) { E(O(t, ';')); return k + 1; }
    if (isT(t, 'if')) {
      E(W(t, 'if')); k = cond(k + 1); k = sub(k, b);
      if (isT(T[k], 'else')) { E(W(T[k], 'else')); if (isT(T[k + 1], 'if')) return stmt(k + 1, b); return sub(k + 1, b); }
      return k;
    }
    if (isT(t, 'while')) { E(W(t, 'while')); k = cond(k + 1); return sub(k, b); }
    if (isT(t, 'do')) { E(W(t, 'do')); k = sub(k + 1, b); if (!isT(T[k], 'while')) fail('C2061', `syntax error: identifier '${T[k].v}'`, T[k]); E(W(T[k], 'while')); k = cond(k + 1); if (!isT(T[k], ';')) fail('C2143', `syntax error: missing ';' before '${T[k].v}'`, T[k]); E(O(T[k], ';')); return k + 1; }
    if (isT(t, 'for')) return forStmt(k, b);
    if (isT(t, 'switch')) {
      E(W(t, 'switch')); k = cond(k + 1);
      if (!isT(T[k], '{')) fail('C2143', "syntax error: missing '{'", T[k]);
      const c = close(k, '{', '}'); E(O(T[k], '{'));
      let j = k + 1; let any = false;
      while (j < c) {
        if (isT(T[j], 'case')) { any = true; const e = caseEnd(j + 1, c); E(W(T[j], 'case')); xexpr(j + 1, e); E(O(T[e], ':')); j = e + 1; continue; }
        if (isT(T[j], 'default') && isT(T[j + 1], ':')) { any = true; E(W(T[j], 'default'), O(T[j + 1], ':')); j += 2; continue; }
        if (!any) fail('C2046', 'illegal case', T[j]);
        j = stmt(j, c);
      }
      E(O(T[c], '}')); return c + 1;
    }
    if (isT(t, 'case') || isT(t, 'default')) fail('C2046', `illegal ${t.v}`, t);
    if (isT(t, 'break') || isT(t, 'continue')) { E(W(t, t.v)); if (!isT(T[k + 1], ';')) fail('C2143', `syntax error: missing ';' before '${T[k + 1].v}'`, T[k + 1]); E(O(T[k + 1], ';')); return k + 2; }
    if (isT(t, 'return')) {
      const e = semi(k + 1); E(W(t, 'return'));
      if (isT(T[k + 1], '{') && close(k + 1, '{', '}') === e - 1) { E(ID(t, '__C'), O(t, '.'), ID(t, 'brace')); braceArgs(k + 1, e - 1); }
      else xexpr(k + 1, e);
      E(O(T[e], ';')); return e + 1;
    }
    if (isT(t, 'throw')) { const e = semi(k + 1); E(W(t, 'throw')); xexpr(k + 1, e); E(O(T[e], ';')); return e + 1; }
    if (isT(t, 'try')) {
      E(W(t, 'try')); k = block(k + 1);
      if (!isT(T[k], 'catch')) fail('C2317', "'try' block starting on line '" + t.line + "' has no catch handlers", T[k]);
      while (isT(T[k], 'catch')) {
        const ct = T[k]; const p = k + 1; const c = close(p, '(', ')');
        if (isT(T[p + 1], '...')) E(W(ct, 'catch'));
        else {
          const ty = parseType(T, p + 1, ctx, file); if (!ty) fail('C2061', `syntax error: identifier '${T[p + 1].v}'`, T[p + 1]);
          E(W(ct, 'catch'), O(T[p], '('), ...ty.toks); if (isId(T[ty.end])) { E(ID(T[ty.end], T[ty.end].v)); ctx.localNames.add(T[ty.end].v); } E(O(T[c], ')'));
        }
        k = block(c + 1);
      }
      return k;
    }
    if (isId(t) && GT_ASSERT.test(t.v) && isT(T[k + 1], '(')) return gtAssert(k);
    if (isId(t) && /^(SUCCEED|FAIL|ADD_FAILURE|GTEST_SKIP)$/.test(t.v) && isT(T[k + 1], '(') && isT(T[k + 2], ')')) {
      const e = semi(k); E(ID(t, 'GT'), O(t, '.'), ID(t, 'end'), O(t, '('), ID(t, 'GT'), O(t, '.'), ID(t, t.v), O(t, '('), O(t, ')')); xexpr(k + 3, e); E(O(t, ')'), O(T[e], ';')); return e + 1;
    }
    if (isLocalDecl(k)) { const e = decl(k, 'stmt'); return e; }
    // wyrażenie;
    const e = semi(k);
    if (isT(t, 'return')) {}
    xexpr(k, e); E(O(T[e], ';')); return e + 1;
  }
  function caseEnd(j, c) { let d = 0; for (; j < c; j++) { const x = T[j]; if (isT(x, '(')) d++; if (isT(x, ')')) d--; if (!d && isT(x, ':')) return j; } fail('C2143', "syntax error: missing ':' before '}'", T[c]); }
  function isLocalDecl(k) {
    let j = k; while (isT(T[j], 'static') || isT(T[j], 'const') || isT(T[j], 'constexpr')) j++;
    if (!typeStart(T, j, ctx)) return false;
    const ty = parseType(T, j, ctx, file); if (!ty) return false;
    const n = T[ty.end];
    if (!isId(n)) return false;
    const a = T[ty.end + 1];
    return isT(a, '=') || isT(a, ';') || isT(a, ',') || isT(a, '(') || isT(a, '{') || isT(a, '[') || isT(a, ':') || isT(a, ')');
  }
  // deklaracja zmiennej (w funkcji): Typ a = 1, b(2), c{3}, d;  mode: 'stmt' | 'for' | 'range'
  function decl(k, mode) {
    const t0 = T[k]; let isStatic = false;
    while (isT(T[k], 'static') || isT(T[k], 'constexpr') || isT(T[k], 'inline') || isT(T[k], 'mutable') || isT(T[k], 'extern')) { if (isT(T[k], 'static')) isStatic = true; k++; }
    const ty = parseType(T, k, ctx, file);
    if (!ty) fail('C2059', `syntax error: '${T[k].v}'`, T[k]);
    let j = ty.end; let first = true;
    const stop = mode === 'for' ? [';'] : [';'];
    const ds = [];
    for (;;) {
      let ref = first ? ty.ref : false, cref = first ? ty.cref : false;
      while (isT(T[j], '&') || isT(T[j], '&&') || isT(T[j], '*')) { if (isT(T[j], '*')) fail('KAPI', 'CappyC++ does not support pointers (*) – use references (&), objects and std::vector', T[j]); ref = T[j].v; j++; }
      if (isId(T[j]) && isT(T[j + 1], '::') && isId(T[j + 2])) j += 2;
      if (!isId(T[j])) fail('C2059', `syntax error: '${T[j].t === 'str' ? 'string' : T[j].v}'`, T[j]);
      const nt = T[j]; j++;
      let arr = null; if (isT(T[j], '[')) { const c = close(j, '[', ']'); arr = [j + 1, c]; j = c + 1; if (isT(T[j], '[')) fail('KAPI', 'CappyC++ supports one-dimensional arrays only – use vector<vector<T>>', T[j]); }
      let init = null;
      if (isT(T[j], '=')) { const e = endAt(j + 1, [',', ';']); init = { k: isT(T[j + 1], '{') && close(j + 1, '{', '}') === e - 1 ? 'brace' : 'expr', a: isT(T[j + 1], '{') ? j + 1 : j + 1, b: e }; j = e; }
      else if (isT(T[j], '(')) {
        const c = close(j, '(', ')');
        if (c === j + 1 && !ty.prim && mode === 'stmt') fail('C2228', `left of '.${'…'}' must have class/struct/union – '${ty.text} ${nt.v}()' declares a function (most vexing parse); write '${ty.text} ${nt.v};'`, nt);
        init = { k: 'ctor', a: j + 1, b: c }; j = c + 1;
      }
      else if (isT(T[j], '{')) { const c = close(j, '{', '}'); init = { k: 'brace', a: j, b: c + 1 }; j = c + 1; }
      ds.push({ nt, ref, cref, arr, init });
      ctx.localNames.add(nt.v);
      first = false;
      if (isT(T[j], ',')) { j++; continue; }
      break;
    }
    if (mode === 'range') return { ty, ds, end: j };
    if (mode === 'parse') { if (!isT(T[j], ';')) { const x = T[j]; fail('C2143', `syntax error: missing ';' before '${x.t === 'eof' ? 'end of file' : x.t === 'str' ? 'string' : x.v}'`, x); } return { ty, ds, end: j, isStatic }; }
    if (!isT(T[j], ';')) { const x = T[j]; fail('C2143', `syntax error: missing ';' before '${x.t === 'eof' ? 'end of file' : x.t === 'str' ? 'string' : x.v}'`, x); }
    const one = (d, withType) => {
      if (withType) { E(...ty.toks.map(x => Object.assign({}, x))); if (d.arr) E(O(d.nt, '['), O(d.nt, ']')); }
      E(ID(d.nt, d.nt.v));
      if (ty.base === 'var' && !d.init) fail('C3531', `'${d.nt.v}': a symbol whose type contains 'auto' must have an initializer`, d.nt);
      const at = out.length; initVal(d, ty);
      if (ty.isConst && !d.ref && !d.arr && out.length > at && isT(out[at], '=')) { out.splice(at + 1, 0, ID(d.nt, '__C'), O(d.nt, '.'), ID(d.nt, 'cst'), O(d.nt, '(')); E(O(d.nt, ')')); }
      // zmienna lokalna static: inicjalizowana raz, żyje między wywołaniami
      if (isStatic && mode === 'stmt' && !d.ref && !d.arr) { if (out.length > at && isT(out[at], '=')) { out.splice(at + 1, 0, ID(d.nt, '__C'), O(d.nt, '.'), ID(d.nt, 'sloc'), O(d.nt, '(')); E(O(d.nt, ')')); } else E(O(d.nt, '='), ID(d.nt, '__C'), O(d.nt, '.'), ID(d.nt, 'sloc'), O(d.nt, '('), O(d.nt, ')')); }
    };
    if (mode === 'for') { ds.forEach((d, n) => { if (n) E(O(d.nt, ',')); one(d, n === 0); }); return j; }
    for (const d of ds) { one(d, true); E(O(T[j], ';')); }
    return j + 1;
  }
  function initVal(d, ty) {
    const nt = d.nt; const I = d.init;
    if (d.arr) {
      if (I && I.k !== 'brace') fail('C2075', `'${nt.v}': initialization requires a brace-enclosed initializer list`, nt);
      E(O(nt, '='), ID(nt, '__C'), O(nt, '.'), ID(nt, 'arr'), O(nt, '<'), ...ty.toks, O(nt, '>'), O(nt, '('));
      if (d.arr[1] > d.arr[0]) xexpr(d.arr[0], d.arr[1]); else E(num(nt, -1));
      if (I && I.b - 1 > I.a + 1) { E(O(nt, ',')); args(I.a + 1, I.b - 1); }
      E(O(nt, ')'));
      return;
    }
    if (d.ref && !d.cref && d.ref !== '&&') {
      if (!I || I.k !== 'expr') fail('C2530', `'${nt.v}': references must be initialized`, nt);
      E(O(nt, '='), ID(nt, '__C'), O(nt, '.'), ID(nt, 'ref'), O(nt, '(')); xexpr(I.a, I.b); E(O(nt, ')')); return;
    }
    if (!I) { if (!ty.prim) { E(O(nt, '='), ID(nt, '__C'), O(nt, '.'), ID(nt, 'ctor'), O(nt, '('), O(nt, ')')); } return; }
    E(O(nt, '='));
    if (I.k === 'expr') { xexpr(I.a, I.b); return; }
    if (I.k === 'ctor') { E(ID(nt, '__C'), O(nt, '.'), ID(nt, 'ctor'), O(nt, '(')); args(I.a, I.b); E(O(nt, ')')); return; }
    if (I.k === 'brace') { E(ID(nt, '__C'), O(nt, '.'), ID(nt, 'brace')); braceArgs(I.a, I.b - 1); return; }
  }
  function forStmt(k, b) {
    const t = T[k]; const p = k + 1; if (!isT(T[p], '(')) fail('C2059', `syntax error: '${T[p].v}'`, T[p]);
    const c = close(p, '(', ')');
    // for zakresowy?  for (deklaracja : kolekcja)
    let colon = -1, d = 0; for (let j = p + 1; j < c; j++) { const x = T[j]; if (isT(x, '(') || isT(x, '[') || isT(x, '{')) d++; else if (isT(x, ')') || isT(x, ']') || isT(x, '}')) d--; else if (!d && isT(x, ';')) break; else if (!d && isT(x, '?')) break; else if (!d && isT(x, ':')) { colon = j; break; } }
    const saveL = new Set(ctx.localNames);
    if (colon > 0) {
      const r = decl(p + 1, 'range'); if (r.end !== colon) fail('C2143', `syntax error: missing ',' before ':'`, T[r.end]);
      const dd = r.ds[0];
      E(W(t, 'foreach'), O(T[p], '('), ...r.ty.toks, ID(dd.nt, dd.nt.v), W(T[colon], 'in'));
      const byRef = dd.ref && !dd.cref && dd.ref !== '&&';
      if (byRef) { E(ID(T[colon], '__C'), O(T[colon], '.'), ID(T[colon], 'refs'), O(T[colon], '(')); xexpr(colon + 1, c); E(O(T[c], ')')); } else xexpr(colon + 1, c);
      E(O(T[c], ')'));
      const e = sub(c + 1, b); ctx.localNames = saveL; return e;
    }
    E(W(t, 'for'), O(T[p], '('));
    let j = p + 1;
    if (!isT(T[j], ';')) { if (isLocalDecl(j)) { j = decl(j, 'for'); } else { const e = endAt(j, [';']); xexpr(j, e); j = e; } }
    if (!isT(T[j], ';')) fail('C2143', `syntax error: missing ';' before '${T[j].v}'`, T[j]);
    E(O(T[j], ';')); j++;
    let e2 = endAt(j, [';'], c); if (!isT(T[e2], ';')) fail('C2143', `syntax error: missing ';' before ')'`, T[c]);
    xexpr(j, e2); E(O(T[e2], ';')); j = e2 + 1;
    xexpr(j, c); E(O(T[c], ')'));
    const e = sub(c + 1, b); ctx.localNames = saveL; return e;
  }
  // EXPECT_EQ(a, b) << "komunikat";  ->  GT.end(GT.EQ(false, "a", "b", a, b) << "komunikat");
  function gtAssert(k) {
    const t = T[k]; const m = GT_ASSERT.exec(t.v); const fatal = m[1] === 'ASSERT'; const what = m[2];
    const c = close(k + 1, '(', ')'); const parts = splitArgs(T, k + 2, c);
    const want = { EQ: 2, NE: 2, LT: 2, LE: 2, GT: 2, GE: 2, TRUE: 1, FALSE: 1, NEAR: 3, DOUBLE_EQ: 2, FLOAT_EQ: 2, STREQ: 2, STRNE: 2, THROW: 2, NO_THROW: 1, ANY_THROW: 1 }[what];
    if (parts.length !== want) fail(parts.length > want ? 'C4002' : 'C4003', `${parts.length > want ? 'too many' : 'not enough'} arguments for function-like macro invocation '${t.v}'`, t);
    const e = semi(c + 1);
    const ranges = []; { let s = k + 2; for (const p of parts) { const a = T.indexOf(p[0]), z = T.indexOf(p[p.length - 1]) + 1; ranges.push([a, z]); s = z + 1; } }
    E(ID(t, 'GT'), O(t, '.'), ID(t, 'end'), O(t, '('), ID(t, 'GT'), O(t, '.'), ID(t, what), O(t, '('), W(t, fatal ? 'true' : 'false'));
    for (const [a, z] of ranges) E(O(t, ','), str(T[a], srcText(a, z)));
    if (what === 'THROW' || what === 'NO_THROW' || what === 'ANY_THROW') {
      const [a, z] = ranges[0];
      E(O(t, ','), O(t, '('), O(t, ')'), O(t, '=>'), O(t, '{'));
      // instrukcja w makrze: wywołanie albo deklaracja (bez średnika)
      const fake = z; const saveT = T[fake]; T[fake] = Object.assign({}, saveT, { t: 'op', v: ';' });
      try { stmt(a, z + 1); } finally { T[fake] = saveT; }
      E(O(t, '}'));
      if (what === 'THROW') { const [a2, z2] = ranges[1]; const ty = parseType(T, a2, ctx, file); E(O(t, ','), str(T[a2], ty ? ty.base : srcText(a2, z2))); }
    } else for (const [a, z] of ranges) { E(O(T[a], ',')); xexpr(a, z); }
    E(O(T[c], ')'));
    xexpr(c + 1, e);
    E(O(T[e], ')'), O(T[e], ';'));
    return e + 1;
  }

  const declParse = k => decl(k, 'parse');
  return { out, xexpr, stmts, params, decl, declParse, initVal, args, braceArgs, srcText, block, splitTop, close };
}

CS.cpp.Emitter = Emitter;
})(typeof window !== 'undefined' ? window : globalThis);
