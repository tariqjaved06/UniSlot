import { useEffect, useState } from 'react';

export function useApiData(load, key) {
  const [response, setResponse] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal, key).then(data => {
      if (!controller.signal.aborted) setResponse({ load, key, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResponse({ load, key, error: error.message });
    });
    return () => controller.abort();
  }, [load, key]);
  return response?.load === load && response.key === key ? response : {};
}
