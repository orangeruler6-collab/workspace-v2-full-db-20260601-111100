module.exports = function createAuthRoutes(deps) {
  const authStore = deps.authStore;

  return {
    '/api/auth/login': function(body, cb) {
      authStore.login(body.username || body.user || '', body.password || '', body._req).then(cb).catch(function(e) {
        cb({ error: e.message });
      });
    },

    '/api/auth/erp-login': function(body, cb) {
      const erpTokens = body.auth_tokens || body.auth_token || body.token || '';
      authStore.erpLogin(erpTokens, body._req).then(function(result) {
        if (typeof deps.onErpAuthorized === 'function') {
          Promise.resolve(deps.onErpAuthorized(erpTokens, result && result.user)).catch(function() {});
        }
        cb(result);
      }).catch(function(e) {
        cb({ error: e.message });
      });
    },

    '/api/auth/erp-wecom-login': function(body, cb) {
      authStore.erpWecomLogin(body.code || '', body._req).then(function(result) {
        const erpToken = result && result.erp_auth_token || '';
        if (result) delete result.erp_auth_token;
        if (typeof deps.onErpAuthorized === 'function' && erpToken) {
          Promise.resolve(deps.onErpAuthorized(erpToken, result && result.user)).catch(function() {});
        }
        cb(result);
      }).catch(function(e) {
        cb({ error: e.message });
      });
    },

    '/api/auth/register': function(body, cb) {
      authStore.register(body, body._req).then(cb).catch(function(e) {
        cb({ error: e.message });
      });
    },

    '/api/auth/me': function(body, cb) {
      cb({ user: body._auth || null });
    },

    '/api/auth/logout': function(body, cb) {
      authStore.logout(body._token || '', body._auth, body._req).then(cb).catch(function(e) {
        cb({ error: e.message });
      });
    }
  };
};
