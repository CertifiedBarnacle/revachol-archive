function staticGo(form) {
  var input = form.querySelector('input[name="q"]');
  var q = input ? input.value.trim() : "";
  if (!q) {
    if (input) input.focus();
    return false;
  }
  var root = form.getAttribute("data-root") || "";
  location.href = root + "app/index.html#search?q=" + encodeURIComponent(q);
  return false;
}
