// The server's HTTP API through `Server.RequestAsync` (ARCH §4.4): sessions, projects, VCS and
// the loaded-location cache. The paths and payloads follow the server protocol
// (`packages/protocol/src/groups/{location,session,message,project,vcs,debug}.ts`), where most
// answers wrap their body in `data`. Every service is injected by `init.js`: this module looks
// none up itself, and nothing here runs at load.

// A Result (ARCH §4.1). Never thrown, never a user-facing sentence.
function ok(value) {
    return { ok: true, value: value };
}

function failure(code, detail) {
    return { ok: false, code: code, detail: detail === undefined || detail === null ? "" : String(detail) };
}

// Why a response failed: the error's `message`, else the raw body, else the status.
function reason(res) {
    const body = res.json;
    if (body !== null && typeof body === "object" && typeof body.message === "string" && body.message !== "") {
        return body.message;
    }
    const raw = typeof res.text === "string" ? res.text.trim() : "";
    if (raw !== "") {
        return raw.length > 400 ? raw.slice(0, 400) : raw;
    }
    if (typeof res.error === "string" && res.error !== "") {
        return res.error;
    }
    return "HTTP " + (typeof res.status === "number" ? res.status : 0);
}

// The body of a JSON answer, unwrapped from the `data` every wrapped endpoint puts it in; the
// body itself when there is no `data` (`/api/location`, `/api/project`).
function payload(json) {
    const wrapped = json !== null && typeof json === "object" && !Array.isArray(json);
    if (wrapped && json.data !== null && json.data !== undefined) {
        return json.data;
    }
    return json === undefined ? null : json;
}

function text(value) {
    return typeof value === "string" ? value : "";
}

function describe(err) {
    if (err !== null && typeof err === "object" && typeof err.message === "string") {
        return err.message;
    }
    return String(err);
}

function createSdk(Server) {
    function encode(value) {
        return Server.EncodeUri(typeof value === "string" ? value : "");
    }

    // A location travels as `location[directory]` (`LocationQuery`,
    // `packages/protocol/src/groups/location.ts`).
    function query(directory) {
        return "location[directory]=" + encode(directory);
    }

    // One request. A rejected promise, or an answer the host could not resolve, is
    // `network.error`; every status the server did answer comes back for the caller to read.
    async function send(method, url, body) {
        let res = null;
        try {
            res = await Server.RequestAsync(method, url, body);
        } catch (err) {
            return { failure: failure("network.error", describe(err)) };
        }
        if (res === null || typeof res !== "object") {
            return { failure: failure("network.error", "no response") };
        }
        // `ServerResponse.status` is 0 when nothing answered.
        if (!res.ok && res.status === 0) {
            return { failure: failure("network.error", reason(res)) };
        }
        return { res: res };
    }

    // `GET /api/location` -> `{directory, project: {id, canonical, directory}}` (`Location.Info`).
    // Cached and sticky after a `git init` (ARCH §2), so callers must not treat it as ground
    // truth for grouping; it is here for the paths and the project id it does report.
    async function location(directory) {
        const got = await send("GET", "/api/location?" + query(directory), undefined);
        if (got.failure) {
            return got.failure;
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        const info = payload(got.res.json);
        const source = info !== null && typeof info === "object" ? info : {};
        const project = source.project !== null && typeof source.project === "object" ? source.project : {};
        const dir = text(source.directory) !== "" ? source.directory : directory;
        const canonical =
            text(project.canonical) !== ""
                ? project.canonical
                : text(project.directory) !== ""
                  ? project.directory
                  : dir;
        return ok({
            directory: dir,
            project: {
                id: text(project.id) !== "" ? project.id : null,
                canonical: canonical,
                directory: text(project.directory) !== "" ? project.directory : dir,
            },
        });
    }

    // `POST /api/session {title, location: {directory}}` -> 200 `{data: Session.Info}`. The
    // server accepts a folder that does not exist (ARCH §2), so the caller `mkdir`s first.
    async function createSession(input) {
        const source = input !== null && typeof input === "object" ? input : {};
        const directory = text(source.directory);
        const title = text(source.title);
        const body = { location: { directory: directory } };
        if (title !== "") {
            body.title = title;
        }
        const got = await send("POST", "/api/session", body);
        if (got.failure) {
            return got.failure;
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        const info = payload(got.res.json);
        const created = info !== null && typeof info === "object" ? info : {};
        const where = created.location !== null && typeof created.location === "object" ? created.location : {};
        return ok({
            id: text(created.id),
            projectID: text(created.projectID) !== "" ? created.projectID : null,
            subpath: text(created.subpath),
            directory:
                text(where.directory) !== ""
                    ? where.directory
                    : text(created.directory) !== ""
                      ? created.directory
                      : directory,
            title: text(created.title) !== "" ? created.title : title,
        });
    }

    // `GET /api/session/{id}` -> 200 `{data: Session.Info}`. The wire keeps the folder in
    // `location.directory`; the answer here also carries it as `directory`, as the host's
    // `Session` interface does, so a move can be confirmed by reading it back.
    async function getSession(id) {
        const got = await send("GET", "/api/session/" + encode(id), undefined);
        if (got.failure) {
            return got.failure;
        }
        if (got.res.status === 404) {
            return failure("session.notFound", reason(got.res));
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        const info = payload(got.res.json);
        const source = info !== null && typeof info === "object" ? info : {};
        const where = source.location !== null && typeof source.location === "object" ? source.location : {};
        const session = {};
        for (const key of Object.keys(source)) {
            session[key] = source[key];
        }
        session.id = text(source.id);
        session.projectID = text(source.projectID) !== "" ? source.projectID : null;
        session.subpath = text(source.subpath);
        session.directory = text(where.directory) !== "" ? where.directory : text(source.directory);
        session.title = text(source.title);
        return ok(session);
    }

    // `GET /api/session/{id}/message` -> 200 `{data: [...], cursor}`. An unreadable body is an
    // empty transcript, not a failure: the caller only reads what is there.
    async function messages(id) {
        const got = await send("GET", "/api/session/" + encode(id) + "/message", undefined);
        if (got.failure) {
            return got.failure;
        }
        if (got.res.status === 404) {
            return failure("session.notFound", reason(got.res));
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        const body = payload(got.res.json);
        return ok(Array.isArray(body) ? body : []);
    }

    // `POST /api/session/{id}/move {directory}` -> 204, keeping the id and the history. The move
    // payload is flat (`SessionMove` in packages/protocol, read as `ctx.payload.directory` by
    // packages/server/src/handlers/session.ts); wrapping it in `location` is a schema error, not
    // a missing folder. A 400 "Directory does not exist: <dir>" means the folder was not there.
    async function moveSession(id, directory) {
        const got = await send("POST", "/api/session/" + encode(id) + "/move", { directory: directory });
        if (got.failure) {
            return got.failure;
        }
        const res = got.res;
        if (res.status === 404) {
            return failure("session.notFound", reason(res));
        }
        if (res.status === 400 && /directory does not exist/i.test(reason(res))) {
            return failure("move.directoryMissing", reason(res));
        }
        if (!res.ok) {
            return failure("http.error", reason(res));
        }
        return ok(undefined);
    }

    // `DELETE /api/session/{id}` -> 204.
    async function deleteSession(id) {
        const got = await send("DELETE", "/api/session/" + encode(id), undefined);
        if (got.failure) {
            return got.failure;
        }
        const res = got.res;
        if (res.status === 404) {
            return failure("session.notFound", reason(res));
        }
        if (!res.ok) {
            return failure("http.error", reason(res));
        }
        return ok(undefined);
    }

    // `PATCH /api/project/{id} {name?, canonical?, icon?, commands?}` -> 200 `Project.Info`.
    async function patchProject(id, patch) {
        const body = patch !== null && typeof patch === "object" && !Array.isArray(patch) ? patch : {};
        const got = await send("PATCH", "/api/project/" + encode(id), body);
        if (got.failure) {
            return got.failure;
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        return ok(payload(got.res.json));
    }

    // `POST /api/vcs/init?location[directory]=…&provider=git` -> 204.
    async function initVcs(directory, provider) {
        const name = text(provider) !== "" ? provider : "git";
        const got = await send("POST", "/api/vcs/init?" + query(directory) + "&provider=" + encode(name), undefined);
        if (got.failure) {
            return got.failure;
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        return ok(undefined);
    }

    // `GET /api/project` -> 200 `Project.Info[]` (no `data` wrapper).
    async function listProjects() {
        const got = await send("GET", "/api/project", undefined);
        if (got.failure) {
            return got.failure;
        }
        if (!got.res.ok) {
            return failure("http.error", reason(got.res));
        }
        const body = payload(got.res.json);
        return ok(Array.isArray(body) ? body : []);
    }

    // `DELETE /api/debug/location?location[directory]=…` -> 204. The endpoint is unstable and
    // this is best effort (ARCH §2: deleting a session does not unlock its folder by itself), so
    // 404 and 405 count as success; a rejection is still `network.error`.
    async function unloadLocation(directory) {
        const got = await send("DELETE", "/api/debug/location?" + query(directory), undefined);
        if (got.failure) {
            return got.failure;
        }
        const status = got.res.status;
        if (status === 204 || status === 404 || status === 405) {
            return ok(undefined);
        }
        return failure("http.error", reason(got.res));
    }

    return {
        location: location,
        createSession: createSession,
        getSession: getSession,
        messages: messages,
        moveSession: moveSession,
        deleteSession: deleteSession,
        patchProject: patchProject,
        initVcs: initVcs,
        listProjects: listProjects,
        unloadLocation: unloadLocation,
    };
}

module.exports = { createSdk };
