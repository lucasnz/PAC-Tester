/*
 * Main Functions
 */
var outCodeMirror;
function evalPac() {
    // clear output
    FindProxyForURL = undefined;
    let result = undefined;
    let err = false;
    let proxyStr = '';
    document.getElementById("pac_file").innerHTML = '';
    document.getElementById("result").innerHTML = '&nbsp;';
    document.getElementById("result").classList.remove('err');
    // if output CodeMirror is already defined, then blank it otherwise create it...
    if (outCodeMirror) {
        outCodeMirror.setValue('');
    }
    else {
        document.getElementById("output").classList.add('script');
        outCodeMirror = CodeMirror(document.getElementById("output"), {
            lineNumbers: false,
            readOnly: 'nocursor',
            mode: "javascript"
         });
    }
    ensureSourceIp();
    // normally the script will be in the codeMirror, but if it's disabled for some reason get it from the textarea.
    let pac_script;
    if (myCodeMirror)
        pac_script = myCodeMirror.getValue();
    else
        pac_script = document.getElementById("pac_script").value;
    if (document.getElementById("logComp").checked)
        pac_script = replaceComparators(pac_script);
    // check script for errors
    JSHINT(pac_script);
    for (let i = 0; i < JSHINT.errors.length; ++i) {
      const lintErr = JSHINT.errors[i];
      if (!lintErr)
        console.log(lintErr);
      else
        appendLine('Error, line: ' + lintErr.line + ', ' + lintErr.reason, true);
    }
    // load script
    const html_script = document.createElement('script');
    html_script.innerHTML = pac_script;
    console.log(pac_script);
    try {
        document.getElementById('pac_file').appendChild(html_script);
    }
    catch(e) {
        proxyStr = result = 'Error: ' + e.message;
        err = true;
    }
    if (typeof FindProxyForURL != 'function') {
        proxyStr = result = "Error: FindProxyForURL is not defined or errors in it mean it can't be imported.";
        err = true;
    }
    if (!err) {
        // define host variable
        const {host, url} = normalizeHostUrl(document.getElementById("url").value);
        if (host == null) {
            result = 'URLError: "' + url + '". URL must contain protocol prefix, e.g. https://';
            proxyStr = result;
            err = true;
        }
        else {
            // execute FindProxyForURL
            appendLine('FindProxyForURL("' + url + '", "' + host + '")');
            try {
                proxyStr = FindProxyForURL(url, host);
                result = 'FindProxyForURL("' + url + '", "' + host + '") => "' + proxyStr + '";'
            }
            catch(e) {
                result = 'Error: ' + e.message;
                proxyStr = result;
                err = true;
            }
        }
    }
    if (result == undefined)
        err = true;
    if (result != '')
        appendLine(result, err);
    updateResult(proxyStr, err);
    FindProxyForURL = undefined;
    return false;
}
/*
 * If the Source IP box is blank, fill it from /ip before the PAC script runs.
 * Falls back to 127.0.0.1 (what browsers typically return from myIpAddress() when
 * no address can be determined) if /ip fails or returns a non-IPv4 address, e.g. IPv6.
 */
function ensureSourceIp() {
    const field = document.getElementById("src_ip");
    if (field.value.trim() != '') {
        console.log('Source IP is already set to "' + field.value.trim() + '" - skipping /ip lookup', true);
        return;
    }
    let ip = '';
    const oReq = new XMLHttpRequest();
    oReq.open("get", '/ip', false);   // synchronous, same approach as dnsResolve()
    try {
        oReq.send();
        if (oReq.status == 200)
            ip = oReq.responseText.trim();
    }
    catch(e) {
        console.log('Error: IP Address lookup failed: ' + e.message, true);
    }
    if (isValidIpAddress(ip)) {
        field.value = ip;
        console.log('Source IP was blank - set to ' + ip + ' from /ip', true);
    }
    else {
        field.value = '127.0.0.1';
        console.log('Source IP was blank and no IPv4 address was available' +
                   (ip ? ' (/ip returned ' + ip + ')' : '') + ' - using 127.0.0.1', true);
    }
}
function normalizeHostUrl(url) {
    // Browsers always have a lower case host name
    let host = null;
    const _URL_REGEX = new RegExp('(^[^:]*:\/\/)([^\/:]+)(.*)')
    const match = _URL_REGEX.exec(url);
    if (match != null && match.length == 4) {
        host = match[2].toLowerCase();
        url = match[1] + host + match[3];
    }
    return {host, url};
}
function updateResult(text, err) {
    document.getElementById("result").textContent = text;
    if (err) {
        document.getElementById("result").classList.add("err");
    }
}
function appendLine(line, err) {
    //console.trace();
    const lineCount = outCodeMirror.lineCount();
    const pos = { // create a new object to avoid mutation of the original selection
        line: lineCount,
        ch: lineCount.length - 1 // set the character position to the end of the line
    }
    console.log(line);
    if (err) line = '// ' + line
    outCodeMirror.replaceRange(line+'\n', pos);
}
function comparison(left, right, comparator) {
    let retVal;
    switch(comparator) {
        case "==":
            retVal = left == right;
            break;
        case ">":
            retVal = left > right;
            break;
        case "<":
            retVal = left < right;
            break;
        case "!=":
            retVal = left != right;
            break;
      }
      appendLine('"' + left + '" ' + comparator + ' "' + right + '" => ' + retVal);
      return retVal;
}
function replaceComparators(pac_script) {
    const matches = [];
    let match;
    pac_script = removeComments(pac_script);
    let temp_pac_script = pac_script;
    // remove end chars from strings
    const regexFindStr = /"(\\"|[^"])*"/g;
    while (null != (match = regexFindStr.exec(pac_script))) {
        //console.log(match);
        const strippedMatch = match[0].replace(/[\|&;{}]/g, ' ');
        if (match[0] != strippedMatch) {
            console.log(strippedMatch);
            temp_pac_script = temp_pac_script.splice(match.index, strippedMatch.length, strippedMatch);
        }
    }

    // chunks with comparators in them
    const REGEX = /(?<left>[^\|&;{}]*)(?<comparator>==|!=|<|>)(?<right>[^\|&;{}]*)/g;
    while (null != (match = REGEX.exec(temp_pac_script))) {
        //console.log(match);
        matches.push(match);
    }

    // search the array in reverse order so that we modify the string from end to start
    // modifying in this order means we don't need to handle changes in string length
    for (let i = matches.length - 1; i >= 0; i--) {
        const newComparator = parseMatch(matches[i].index, matches[i][0].length, pac_script);
        //console.log(newComparator);
        pac_script = pac_script.splice(newComparator.replaceStart, newComparator.replaceLen, newComparator.text);
    }
    return pac_script;
}
function parseMatch(index, length, pac_script) {
    // because we removed some characters, we are taking the orginal pac_script and parsing them
    const compareStr = pac_script.substr(index, length)
    //console.log(compareStr);
    const REGEX = /(?<left>[\s\S]*)(?<comparator>==|!=|<|>)(?<right>[\s\S]*)/;
    const match = REGEX.exec(compareStr)

    let left = match.groups.left;
    let numBracket = 0;
    let start = 0;
    for (let i = left.length; i > 0; i--) {
        if (left[i] == ")") numBracket++;
        if (left[i] == "(") numBracket--;
        if (numBracket < 0) {
            start = i + 1;
            break;
        }
    }
    //console.log("start: '" + start + "', left: '" + left.substring(start) + "'");
    left = left.substring(start).trim();

    let right = match.groups.right;
    numBracket = 0;
    let end = right.length;
    for (let i = 0; i < right.length; i++) {
        if (right[i] == "(") numBracket++;
        if (right[i] == ")") numBracket--;
        if (numBracket < 0) {
            end = i;
            break;
        }
    }
    //console.log("end: '" + end + "', right: '" + right.substring(0, end) + "'");
    right = right.substring(0, end).trim();
    const comparator = match.groups.comparator.trim();
    const replaceStart = index + start;
    const replaceLen = match.groups.left.length - start + match.groups.comparator.length + end;
    const leftSpace = (/^\s*/.exec(match.groups.left))[0];
    const rightSpace = (/\s*$/.exec(match.groups.right))[0];

    const newComparator = leftSpace + "comparison(" + left + ", " + right + ", '" + comparator + "')" + rightSpace;
    return {"replaceStart": replaceStart, "replaceLen": replaceLen, "text": newComparator};
}
String.prototype.splice = function(start, length, replacement) {
    return this.substr(0, start) + replacement + this.substr(start + length);
}
function removeComments(pac_script) {
    return pac_script.replace(/\/\*[\s\S]*\*\/|\s*\/\/.*$/gm, '');
}
/*
 * Override Proxy PAC function to provide logging
 */
function myIpAddress(){
    const ret = document.getElementById("src_ip").value;
    appendLine('myIpAddress() => "' + ret + '";');
    return ret;
}
function dnsResolve(host) {
    if (host == null)
        return null;
    console.log('dnsResolve("' + host + '")');
    // if we have an specificed IP, skip the next bit and return it.
    let ip = (document.getElementById("dst_ip").value).trim();
    if (ip == '') {
        ip = null;
        let json;
        const oReq = new XMLHttpRequest();
        oReq.onload = function () {
            json = JSON.parse(this.responseText);
            console.log(json);
        }
        //oReq.open("get", 'https://8.8.8.8/resolve?name=' + host, false);
        oReq.open("get", '/resolve?name=' + encodeURIComponent(host), false);
        try {
            oReq.send();
        }
        catch(e) {
            appendLine('Error: DNS lookup failed: ' + e.message, true);
        }
        if (json && json.Answer)
            ip = json.Answer[json.Answer.length-1].data;
    }
    appendLine('dnsResolve("' + host + '") => "' + ip + '";');
    return ip;
}
var dnsDomainIs = functionLogging(dnsDomainIs);
var dnsDomainLevels = functionLogging(dnsDomainLevels);
var isInNet = functionLogging(isInNet);
var isPlainHostName = functionLogging(isPlainHostName);
var isResolvable = functionLogging(isResolvable);
var localHostOrDomainIs = functionLogging(localHostOrDomainIs);
var shExpMatch = functionLogging(shExpMatch);
var weekdayRange = functionLogging(weekdayRange);
var dateRange = functionLogging(dateRange);
var timeRange = functionLogging(timeRange);
var alert = function(str) {
    appendLine('alert("' + str +'");');
}

function functionLogging(orginalFunction) {
    const newFunction = function(...args) {
        let logStr = orginalFunction.name + '('
        for(let i = 0; i < args.length ;i++) {
            // if not the last item
            if (i < args.length-1)
                logStr = logStr + '"' + args[i] + '", ';
            else
                logStr = logStr + '"' + args[i] + '")';
        };
        //console.log(logStr);
        const ret = orginalFunction(...args);
        appendLine(logStr + ' => ' + ret + ';');
        return ret;
    };
    return newFunction;
}