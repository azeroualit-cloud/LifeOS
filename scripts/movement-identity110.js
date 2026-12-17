if (method === "getMovementIdentity110") {
        const {id,row} = args[0] || {};
        if (typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
          const {results} = await env.DB.prepare("SELECT source_row FROM movements WHERE import_id=? LIMIT 2").bind("APP-"+id).all();
          if (results.length>1) return fail("Identificativo non univoco.",409);
          return response({row:results[0]?.source_row ?? 0});
        }
        if (!Number.isSafeInteger(row) || row<2) return fail("Riferimento non valido.",400);
        const found = await env.DB.prepare("SELECT source_row FROM movements WHERE source_row=?").bind(row).first();
        return response({row:found?.source_row ?? 0});
      }
