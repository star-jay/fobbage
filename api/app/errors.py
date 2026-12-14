from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message


def not_found(msg: str = "Not found") -> ApiError:
    return ApiError(404, "not_found", msg)


def unauthorized(msg: str = "Missing or invalid token") -> ApiError:
    return ApiError(401, "unauthorized", msg)


def forbidden(msg: str = "Not allowed") -> ApiError:
    return ApiError(403, "forbidden", msg)


def wrong_phase(msg: str = "Not possible in this phase of the game") -> ApiError:
    return ApiError(409, "wrong_phase", msg)


def validation(msg: str) -> ApiError:
    return ApiError(422, "validation", msg)


def install_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return JSONResponse(
            status_code=exc.status, content={"error": {"code": exc.code, "message": exc.message}}
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        first = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(p) for p in first.get("loc", []) if p != "body")
        return JSONResponse(
            status_code=422,
            content={"error": {"code": "validation", "message": f"{loc}: {first.get('msg', 'invalid')}"}},
        )
