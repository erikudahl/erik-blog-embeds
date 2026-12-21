"use strict";
const requestedView = new URLSearchParams(location.search);
if (requestedView.has("plant") || requestedView.has("date") || requestedView.get("view") === "trimming") {
  location.replace("/erik-blog-embeds/bonsai/trimming.html" + location.search + location.hash);
}
