app = open('public/app.js').read()
start = app.index('/* ---------------- my voice ---------------- */')
end = app.index('/* ---------------- history ---------------- */')
new = open('new_views.js').read()
app = app[:start] + new + app[end:]
old_routes = "const routes = { studio: viewStudio, library: viewLibrary, voice: viewVoice, history: viewHistory, settings: viewSettings, admin: viewAdmin };"
new_routes = "const routes = { studio: viewStudio, library: viewLibrary, voice: viewVoice, clone: viewClone, history: viewHistory, settings: viewSettings, admin: viewAdmin };"
assert old_routes in app
app = app.replace(old_routes, new_routes)
open('public/app.js', 'w').write(app)

html = open('public/studio.html').read()
anchor = '      <a href="#/voice" data-route="voice"><i>◎</i> صوتك المستنسخ</a>\n'
assert anchor in html
html = html.replace(anchor, anchor + '      <a href="#/clone" data-route="clone"><i>◌</i> استنساخ الصوت</a>\n')
open('public/studio.html', 'w').write(html)
print('spliced; viewClone:', 'function viewClone' in app, '| route:', 'clone: viewClone' in app)
