import { OllamaEmbeddings } from './ollama.embeddings.js';

describe('OllamaEmbeddings (fetch simulado)', () => {
  it('POST /api/embed com o modelo e os prefixos do nomic', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ embeddings: [[1], [2]] })),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ embeddings: [[3]] })),
      );
    const e = new OllamaEmbeddings(
      'http://ollama:11434',
      'nomic-embed-text',
      fetch,
    );

    expect(await e.documentos(['a', 'b'])).toEqual([[1], [2]]);
    expect(await e.consulta('anime')).toEqual([3]);

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://ollama:11434/api/embed');
    expect(JSON.parse(init?.body as string)).toEqual({
      model: 'nomic-embed-text',
      input: ['search_document: a', 'search_document: b'],
    });
    expect(JSON.parse(fetch.mock.calls[1][1]?.body as string).input).toEqual([
      'search_query: anime',
    ]);
  });

  it('erro HTTP ou resposta incompleta vira erro', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ embeddings: [] })));
    const e = new OllamaEmbeddings(undefined, undefined, fetch);
    await expect(e.consulta('x')).rejects.toThrow('500');
    await expect(e.consulta('x')).rejects.toThrow('não devolveu');
  });
});
