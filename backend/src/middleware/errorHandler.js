// Turns errors thrown in the services into JSON answers like { "error": "...", "field": "..." }.
// Errors that carry a status (HttpError, LinkError) keep it; everything else is a 500.
function errorHandler(err, req, res, next) {
  if (err && err.status) {
    const body = { error: err.message };
    if (err.field) body.field = err.field;
    return res.status(err.status).json(body);
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = errorHandler;