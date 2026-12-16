export function notFound(req, res) {
    res.status(404).json({ error: "Not found" });
}

export function errorHandler(err, req, res, next) {
    if ((err.status || 500) >= 500) {
        console.error(err);
        return res
            .status(500)
            .json({ error: "Something went wrong" });
    }
    res.status(err.status).json({ error: err.message });
}
