if (method === "getRevisions110") {
        const {results} = await env.DB.prepare("SELECT area,rev FROM lo_revision110 WHERE area IN ('food','bloom')").all();
        const token = request.headers.get("cf-access-authenticated-user-email") || request.headers.get("cookie")?.match(/(?:^|;\s*)liquidita_session=([^;]+)/)?.[1];
        if (!token) return response({});
        const key = await crypto.subtle.digest("SHA-256",new TextEncoder().encode("lifeos-references-110|"+url.origin+"|"+token));
        const scope = Array.from(new Uint8Array(key)).map(n=>n.toString(16).padStart(2,"0")).join("");
        return response({...Object.fromEntries(results.map(r=>[r.area,r.rev])),day:new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome"}).format(new Date()),scope});
      }
