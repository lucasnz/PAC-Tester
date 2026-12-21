/*
 * Opens the PAC Tester with the example in divId pre-loaded.
 * The script is passed in the URL fragment (/#pac=<encoded script>), so no server
 * round-trip is needed and the fragment is never sent to the server.
 * Updating the link's href (rather than navigating from script) lets the browser handle
 * click, middle-click and Ctrl/Cmd+click natively.
 * Existing calls in pacfunctions.html: onmousedown/onclick="postPacTest(event, 'exId');"
 */
function postPacTest(event, divId) {
    event = event || window.event;
    const link = event.currentTarget || event.target.closest('a');
    // textContent returns the decoded text, so &lt; &gt; &amp; need no unescaping
    const pac_script = document.getElementById(divId).textContent.trim() + '\n';
    link.href = '/#pac=' + encodeURIComponent(pac_script);
    return true;
}
