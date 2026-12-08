"""The Lambda handler must never write sign-in tokens to the logs."""

import logging
from typing import Any

import main

TOKEN = "eyJhbGciOiJSUzI1NiJ9.secret-payload.signature"


def _api_event(path: str) -> dict[str, Any]:
    """A minimal API Gateway (HTTP API v2) event carrying a Bearer token."""
    return {
        "version": "2.0",
        "routeKey": "$default",
        "rawPath": path,
        "rawQueryString": "",
        "headers": {"host": "example", "authorization": f"Bearer {TOKEN}"},
        "requestContext": {
            "http": {"method": "GET", "path": path, "protocol": "HTTP/1.1", "sourceIp": "127.0.0.1", "userAgent": "test"},
            "requestId": "test",
            "stage": "$default",
            "domainName": "example",
            "accountId": "0",
            "apiId": "example",
            "routeKey": "$default",
            "time": "now",
            "timeEpoch": 0,
        },
        "isBase64Encoded": False,
    }


def test_handler_does_not_log_the_authorization_token(caplog: Any) -> None:
    with caplog.at_level(logging.DEBUG):
        response = main.handler(_api_event("/version"), None)

    assert response["statusCode"] == 200
    assert TOKEN not in caplog.text
    assert "Bearer" not in caplog.text
