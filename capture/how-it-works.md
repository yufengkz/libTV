# How it works

Deep mode: what the site's JavaScript is made of and what its start page did while we watched.

## Its JavaScript

Analysed 105 script(s) from https://www.liblib.tv/: 104 module(s), 403 endpoint(s), 8 route(s), bundled with browserify/tsc.

Evidence ev_48be17f5883567537b3e2b96fa8acf3f8a185ebd9c5880128dd4c66b1732e3d6.

```json
{
  "api_operations": [],
  "app_kind": "unknown",
  "bundlers": [
    "browserify",
    "tsc"
  ],
  "edges": [
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#1",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#<anonymous@1>@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#1",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#a.exports@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#1",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#t.onreadystatechange@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#1",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#t@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#1",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#u@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "requires",
      "to": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#<anonymous@1>@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c.all@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c.prototype.catch@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c.prototype.then@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c.race@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c.reject@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c.resolve@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#d@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#f@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#i.reject@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#i.resolve@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#m@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#n@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#p@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#r@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#u.prototype.callFulfilled@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#u.prototype.callRejected@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#u.prototype.otherCallFulfilled@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#u.prototype.otherCallRejected@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#u@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#3",
      "kind": "requires",
      "to": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#2"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#3",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#<anonymous@1>@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "requires",
      "to": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#3"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#<anonymous@1>@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#C@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#G@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J._initStorage@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.clear@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.dropInstance@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.getItem@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.iterate@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.key@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.keys@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.length@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.removeItem@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#J.setItem@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#K@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#N@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#P@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Q@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#S@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#X@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Y@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z._initStorage@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.clear@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.dropInstance@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.getItem@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.iterate@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.key@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.keys@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.length@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.removeItem@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#Z.setItem@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#_@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#a.onabort@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#a.oncomplete@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#a.ready().then callback@1@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#b@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#c@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#d@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#e.prototype._extend@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to": "fn:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#e.prototype._getSupportedDrivers@1"
    },
    {
      "from": "bundle-module:liblibai-web-static.liblib.cloud/liblibtv_online/static/_next/static/chunks/2bg-z-l68ahl0.js#4",
      "kind": "defines",
      "to":
```

## Ten seconds of it

Watched https://www.liblib.tv/ for 10000ms: 2 request outline(s), 1 console entr(y/ies).

Evidence ev_e640168108bfced5a1e222edc09be0c35352890b52197075986ec61562d46835.

```json
{
  "accessibility": null,
  "console": {
    "count": 1,
    "entries": [
      {
        "level": "error",
        "source": "network"
      }
    ],
    "has_text": false
  },
  "dom": {
    "attribute_names": [
      "alt",
      "aria-atomic",
      "aria-current",
      "aria-describedby",
      "aria-disabled",
      "aria-expanded",
      "aria-haspopup",
      "aria-hidden",
      "aria-label",
      "aria-live",
      "aria-modal",
      "aria-relevant",
      "aria-selected",
      "as",
      "async",
      "charset",
      "class",
      "clip-path",
      "clip-rule",
      "color-interpolation-filters",
      "content",
      "crossorigin",
      "d",
      "data-base-ui-portal",
      "data-canvas-entry-key",
      "data-centered",
      "data-css-hash",
      "data-detail-route-background",
      "data-fixed",
      "data-hover",
      "data-libtv-user-actions",
      "data-mantine-color-scheme",
      "data-mantine-shared-portal-node",
      "data-mantine-styles",
      "data-masonry-cover",
      "data-modal-content",
      "data-nscript",
      "data-page-overlay-scrollbar",
      "data-pool-key",
      "data-portal",
      "data-precedence",
      "data-rc-order",
      "data-rc-priority",
      "data-scroll-fade",
      "data-scroll-locked",
      "data-scrollbars",
      "data-size",
      "data-slot",
      "data-sso-bridge",
      "data-switch",
      "data-token-hash",
      "decoding",
      "defer",
      "disablepictureinpicture",
      "disableremoteplayback",
      "draggable",
      "dy",
      "fetchpriority",
      "fill",
      "fill-opacity",
      "fill-rule",
      "filter",
      "filterunits",
      "flood-opacity",
      "gradientunits",
      "height",
      "hidden",
      "href",
      "http-equiv",
      "id",
      "in",
      "in2",
      "k2",
      "k3",
      "lang",
      "loading",
      "loop",
      "name",
      "nomodule",
      "offset",
      "operator",
      "overflow",
      "placeholder",
      "playsinline",
      "preload",
      "preserveaspectratio",
      "rel",
      "result",
      "role",
      "sizes",
      "src",
      "stddeviation",
      "stop-color",
      "stop-opacity",
      "stroke",
      "stroke-linecap",
      "stroke-linejoin",
      "stroke-width",
      "style",
      "tabindex",
      "title",
      "transform",
      "type",
      "value",
      "values",
      "viewbox",
      "width",
      "x",
      "x1",
      "x2",
      "xmlns",
      "xmlns:xlink",
      "y",
      "y1",
      "y2"
    ],
    "elements_by_name": {
      "aside": 1,
      "body": 1,
      "button": 155,
      "defs": 1,
      "div": 570,
      "feblend": 2,
      "fecolormatrix": 2,
      "fecomposite": 1,
      "feflood": 1,
      "fegaussianblur": 1,
      "feoffset": 1,
      "filter": 1,
      "g": 3,
      "head": 1,
      "header": 1,
      "html": 1,
      "iframe": 3,
      "img": 62,
      "input": 1,
      "lineargradient": 2,
      "link": 59,
      "main": 1,
      "meta": 17,
      "nav": 3,
      "next-route-announcer": 1,
      "noscript": 1,
      "p": 24,
      "path": 166,
      "script": 126,
      "section": 3,
      "span": 266,
      "stop": 5,
      "style": 22,
      "svg": 129,
      "title": 1,
      "video": 24
    },
    "text_nodes": 190,
    "total_nodes": 1857,
    "truncated": false
  },
  "dropped_events": 0,
  "frame_origins": [
    "https://www.liblib.tv"
  ],
  "network": {
    "request_count": 2,
    "requests": [
      {
        "initiator": "script",
        "method": "POST",
        "mime_type": "application/json",
        "response_headers": {
          "credentials_present": [],
          "kept": {
            "access-control-allow-credentials": {
              "value_length": 4
            },
            "access-control-allow-headers": {
              "value_length": 1
            },
            "access-control-allow-methods": {
              "value_length": 1
            },
            "access-control-allow-origin": {
              "value_length": 21
            },
            "access-control-expose-headers": {
              "value_length": 1
            },
            "content-encoding": "gzip",
            "content-type": "application/json",
            "date": {
              "value_length": 29
            },
            "msegw-request-id": {
              "value_length": 36
            },
            "req-arrive-time": {
              "value_length": 13
            },
            "req-cost-time": {
              "value_length": 1
            },
            "resp-start-time": {
              "value_length": 13
            },
            "server": {
              "value_length": 11
            },
            "vary": {
              "value_length": 84
            },
            "x-envoy-upstream-service-time": {
              "value_length": 1
            }
          }
        },
        "status": 200,
        "type": "XHR",
        "url": "https://api2.liblib.art/api/www/log/acceptor/f"
      },
      {
        "initiator": "script",
        "method": "POST",
        "mime_type": "",
        "response_headers": {
          "credentials_present": [],
          "kept": {
            "access-control-allow-origin": {
              "value_length": 1
            },
            "connection": {
              "value_length": 10
            },
            "content-length": "0",
            "date": {
              "value_length": 29
            },
            "server": {
              "value_length": 9
            },
            "timing-allow-origin": {
              "value_length": 1
            },
            "vary": {
              "value_length": 69
            },
            "x-log-requestid": {
              "value_length": 32
            }
          }
        },
        "status": 200,
        "type": "Fetch",
        "url": "https://proj-xtrace-a6d5b57e5b99e36cd9499d77c8b168-cn-hangzhou.cn-hangzhou.log.aliyuncs.com/rum/web/v2?workspace=default-cms-1652080443454191-cn-hangzhou&service_id=g9m3a0kv73@4beb0f9ec0291ac973109"
      }
    ]
  },
  "origin": "https://www.liblib.tv/",
  "resources": [
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/785ad06f390049d4837e32aece721659/a937777e8f04d1288034c276c4e699cc482dfdc7.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/e8a6028962b2445b9667f9c00f039daa/9c6898eafd3e0817d8daa48bfbd5b1c9b6bffb5e.png?x-oss-process=image/resize,w_400,m_lfit/format,webp/ignore-error,1"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/2e3b742499ce492db655525cbc7993dc/90f2591c8961cae9f7aeb13930f6c079265cc9e0.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/0b3c191849b34d31acd2a2f5fb63f821/37c5c748d16cf02e8c3982a2b4c0fecb8c84f04d77d0ba32ddfcf1d4dd25a7ed.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/b01d694340f94be8a2018bf9bd34a088/a772c7d46c4de0a9547ee5cc0ef1930293efa698.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/83b501cded594b27ac559a6ebc6be5ed/e7c5d23c0fb6acdfb4f68926ee1105fe1df4248f.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/83b501cded594b27ac559a6ebc6be5ed/b7260ae3961207a36bc76155a4fdb92d6e796785.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/719cadb647b04dc7af08d60b4d7da1d9/346e67e81d9c8d3d47b314c0ceac149b3ecc0284.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/a6c82cbe68b54afba1cd353f641ca55c/c81ee279944355ea9fc5391836dac90d4909467a.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/de0671ef0b894bdaa78506d5c1a46c65/744dace41e47ddf56049e2f7c47b95f8fc5735e2.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/973f95eea51849a0b4c7b48fb09c4b07/efcd538ef8a63aade4bd350318584030e194ab1e.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/a6c82cbe68b54afba1cd353f641ca55c/5f4682ec1f7674b94989c61d3e1a811cf1b0c60a.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/7769a090dda6411dbed73c8da22ea01e/221666745440cdf3d86752ba6510acad4cdc12d7.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/d28c5951d0c242eb88d22a63ea3ec66a/7dd8f91f648c447e9d605644fd7cb27c0901a514.png?x-oss-process=image%2Fresize%2Cw_400%2Cm_lfit%2Fformat%2Cwebp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/05180e48667e4709bff5bfffc7370618/f9c95cfe96eee0fbaed22e288b5019fc52398d385b7bb5073d87dcc4d9245774.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/d28c5951d0c242eb88d22a63ea3ec66a/74c0b766fe8a3801cda9acbbfb60fcb920c7e5e3.webp?x-oss-process=image%2Fresize%2Cw_400%2Cm_lfit"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/c124bbc3b9ff4c60b4311c1b77d90a0f/0cab8bf104082e001829892e053c7f42174be11b.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/55eb64475cbd4bff8bdda4d44e966e91/65e8998982f579adfa1f2439d338d05769d50fa667c1ac4e5fa8bb5e4436c830.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/web/avatar/avatar1.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/banner/1793355443965.png?x-oss-process=image/resize,w_400,m_lfit/format,webp/ignore-error,1"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/a015ad0682e441c5a70fd7cac0fc563a/e5a649c226fd8287038062d261ec8f61d146a9fa1b49e3eef3d5f423fa2749da.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/fa89e20e562f420fac388fabe88a177a/4c527993ccf0493e1e1989a42127d9afa936007c.jpg?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/8244a30ac2e94d9289e7216922b50a09/59772806294b9a63f77d8a9e34a949ad677030e1.webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/banner/1794224482113.png?x-oss-process=image/resize,w_400,m_lfit/format,webp/ignore-error,1"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtvgw.qiyukf.net/030a2dfc3e9f30c56d93b47b12ea2293.png?imageView&thumbnail=300x300"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/8244a30ac2e94d9289e7216922b50a09/be0431646083a70b47e9b513d8ca8f7b435f9c27.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/a01310d35e6f4eca9b6f1906dbd4fbc2/da623a4a40c00db96c1e9f9c2f5786eabc3ac605.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/785ad06f390049d4837e32aece721659/cef0dbad98eb4a28e355c601a276433f0bdf90008b0b6bcebdd10fedc8bcd379.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/web/8244a30ac2e94d9289e7216922b50a09/c2ef199f-c9b7-4f24-9d0f-cfb6169deb3d.jpg?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/c124bbc3b9ff4c60b4311c1b77d90a0f/5f3158331c60f14b5828e3e3d8df99229d9c492346dd8f7457f00f1a6c37de89.jpg?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "font/woff2",
      "type": "Font",
      "url": "https://www.liblib.tv/assets/fonts/Inter-latin-variable.woff2"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/a7c59925c301ddc58f1e3157a6c7b866/465b59cd27e12b4c905e7a1854b2f36b8d3dd1392a938f7160d8ec5336076dd8.jpg?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/0b3c191849b34d31acd2a2f5fb63f821/91512d1890bc3e2220e90867ab2d92507a1491b7.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/70a305c50c704a778db114468830617b/43df57d720f983795db62c96952a44a86d1bc27a.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/fd5f7269f3ce43bd8333dbc6df51c789/28d21f3d2635e86bbc1118785cdb0fe067c65eb8.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/9f7f3701b6144396b5d27437a8ef8cb4/5169181fa22436a8cca8d091eaada49501652df483f24dbae5f0e77778c02ca1.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/31fd86e94fdc400a8490edad6cbef191/70ac399815c8850472f632a926b7bc944a9155d4b51c450b8fc96bb091f45037.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/55eb64475cbd4bff8bdda4d44e966e91/534e52f53fdccbb2a97be1c6c18246ec78c20e83.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/738d6525b99b456ba170c3478516dae2/5fb45b1798af5a89d203776bf01f4f9fd455e0ba.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/banner/icon_clapper_1795936450.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/fd5f7269f3ce43bd8333dbc6df51c789/48374a3b3d0ba8d88c0d144ace2ede38d5e4f0ac.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/0c8bad1646dd40ad8d55d1ff6e289ccd/f53f11ee659e6eb0c67f46192555e6c68a8eb84a01959e3ca17a357fd32a3b6d.jpeg?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/sd-gen-save-img/genius_playground/image/ff4714f009b9402d8e6dde2b39847eb6/1043583582_386de6345d12407296bc20cb3bd3465a.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/banner/1794921186613.png?x-oss-process=image/resize,w_400,m_lfit/format,webp/ignore-error,1"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/d28c5951d0c242eb88d22a63ea3ec66a/79eb92214ecbaeb199200492ea0128576a389672.png?x-oss-process=image%2Fresize%2Cw_400%2Cm_lfit%2Fformat%2Cwebp"
    },
    {
      "mime_type": "image/png",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/8244a30ac2e94d9289e7216922b50a09/3455ba7f1e0fcc544d083aaaf891a1a712804073.png"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/4b8fec7c93a8497296d233ec589568d8/da7249e3e32ade904b683b51262c4e5640eb89daa3e914c1f36f6efe2a7b0f12.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/8244a30ac2e94d9289e7216922b50a09/b305a648ffb99486574b7c11cf44cb89b092a8c7.webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/a015ad0682e441c5a70fd7cac0fc563a/3e0e0c380aedcd54e28e1cecd20fb3a0b78a2a79.jpg?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/b1d271532014466fa0b08546ded688bc/7b143d3ce1c348e888c5724f097a8f5e3dc0d59d.png?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/ae93620a110f4bebbf8932e6a045ec4d/3f4d61816c22cf8edbe04da4309073dd995e36fb.jpg?x-oss-process=image%2Fresize%2Cw_400%2Cm_lfit%2Fformat%2Cwebp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/44588d6d2e0d41a0af437ddf5776f5e0/c4fe8e39b258c6238ec3a4877b3f574b85b96a92.jpeg?x-oss-process=image%2Fresize%2Cw_400%2Cm_lfit%2Fformat%2Cwebp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://liblibai-online.liblib.cloud/img/fa89e20e562f420fac388fabe88a177a/2aec1cb28dbfc141fa38f364dcafd448faeb79c1d14a083a0c4d9052de5802b6.jpg?x-oss-process=image/resize,w_60,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/1b7214f7225b4864bb4a9e6ab2e9d1da/738160e97c87ddb43c37f1a11b919b0a94e53696.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/3aeabbf6448b47c6ac3a06c8b37464c3/b3dd9f75c2f9ec0d5721c25613cbb65f8af5bd1d.png?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://libtv-res.liblib.art/upload-images/0c8bad1646dd40ad8d55d1ff6e289ccd/e0a0bdfd7c3092d54729f52d82a0bfa6e25dfe57.jpg?x-oss-process=image/resize,w_900,m_lfit/format,webp"
    },
    {
      "mime_type": "image/webp",
      "type": "Image",
      "url": "https://li
```
