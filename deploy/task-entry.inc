# The retired browser bundle is no longer served from the Task domain.
location ^~ /assets/ {
    return 404;
}

location ^~ /pdfjs/ {
    return 404;
}

location = /favicon.ico {
    return 404;
}

location / {
    add_header Cache-Control "no-store" always;
    if ($request_method !~ ^(GET|HEAD)$) {
        return 405;
    }
    # An explicit empty fragment clears the retired app's hash route.
    return 302 "/beike/#";
}
