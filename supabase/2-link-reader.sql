-- Our Lists: link reader for the web/iPhone version.
-- Browsers can't read other websites directly, so the web app asks the
-- database to download the product page, then reads the name and price itself.
-- Paste into Supabase > SQL Editor > New query, then press Run (after 1-schema.sql).

create extension if not exists http with schema extensions;

create or replace function public.fetch_page(p_url text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  host text;
  r extensions.http_response;
begin
  if auth.uid() is null
     or not exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'Not allowed';
  end if;

  -- Only public web pages: no local or private network addresses.
  host := lower(substring(p_url from '^https?://([^/:?#]+)'));
  if host is null
     or host !~ '\.'
     or host ~ '^(localhost|127\.|10\.|0\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[01])\.)'
     or host ~ '(\.internal|\.local|\.localhost|supabase\.co)$' then
    raise exception 'URL not allowed';
  end if;

  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '10');
  r := extensions.http((
    'GET',
    p_url,
    array[
      extensions.http_header('User-Agent',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'),
      extensions.http_header('Accept-Language', 'en-US,en;q=0.9')
    ],
    null,
    null
  )::extensions.http_request);
  return left(r.content, 1500000);
end $$;

revoke execute on function public.fetch_page(text) from public, anon;
grant execute on function public.fetch_page(text) to authenticated;

-- Make the API see the changes right away.
notify pgrst, 'reload schema';
