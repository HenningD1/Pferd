import pathlib
s = pathlib.Path('src')
html = f'''<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>Gangbild – Ganganalyse & Box-Überwachung</title>
<style>
{(s/'style.css').read_text()}
</style>
</head>
<body data-leiste="offen">
{(s/'body.html').read_text()}
<script>
{(s/'regelwerk.js').read_text()}
{(s/'signal.js').read_text()}
{(s/'gang.js').read_text()}
{(s/'boxlogik.js').read_text()}
{(s/'tagebuch.js').read_text()}
{(s/'kosten.js').read_text()}
{(s/'app.js').read_text()}
</script>
</body>
</html>
'''
pathlib.Path('index.html').write_text(html)
print(len(html))
