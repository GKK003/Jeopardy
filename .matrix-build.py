import json, urllib.request, urllib.parse, time, html, random, collections, sys
from pathlib import Path

ROOT=Path.cwd(); DATA=ROOT/'src/data/questions.json'
random.seed(20261212)
def get_json(url):
    req=urllib.request.Request(url,headers={'User-Agent':'JeopardyMatrixBuilder/1.0'})
    return json.loads(urllib.request.urlopen(req,timeout=25).read().decode('utf-8'))
def collect(diff,need):
    out=[]; seen=set(); retries=0
    while len(out)<need:
        url=f'https://opentdb.com/api.php?amount=50&difficulty={diff}&type=multiple&encode=url3986'
        try:
            payload=get_json(url)
            if payload.get('response_code')==5:
                time.sleep(5.2);continue
            if payload.get('response_code')==4: raise RuntimeError(f'OpenTDB exhausted {diff}: {len(out)}')
            if payload.get('response_code')!=0: raise RuntimeError(f'OpenTDB error {payload.get("response_code")}')
            for q in payload['results']:
                row={k:html.unescape(urllib.parse.unquote(q[k])) for k in ('question','correct_answer','category')}
                key=(row['question'],row['correct_answer'])
                if key not in seen:seen.add(key);out.append(row)
                if len(out)>=need:break
            print(f'Fetched {diff}: {len(out)}/{need}',flush=True)
            retries=0;time.sleep(5.2)
        except Exception as e:
            retries+=1
            if retries>5:raise
            print(f'Retry {diff}: {e}',flush=True);time.sleep(5.2)
    return out
def translate_batch(texts):
    # Translate one sanitized source sentence per line so each result stays aligned.
    clean=[__import__('re').sub(r'[?!]','',x.replace('\n',' ')).strip() for x in texts]
    text='\n'.join(clean)
    url='https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ka&dt=t&q='+urllib.parse.quote(text)
    for attempt in range(5):
        try:
            data=get_json(url)
            groups=data[0]
            result=[str(group[0]).strip() for group in groups if group and isinstance(group[0],str)]
            if len(result)==len(texts) and all(result):return result
            if len(texts)==1 and result:return [' '.join(result)]
            if len(texts)>1:
                mid=len(texts)//2
                return translate_batch(texts[:mid])+translate_batch(texts[mid:])
            raise RuntimeError(f'translate line mismatch {len(result)} != {len(texts)}')
        except Exception:
            if attempt==4:raise
            time.sleep(1+attempt*2)
def translate_rows(rows,label,cache):
    out=cache.setdefault('translated_ctx',{}).setdefault(label,[]);batch_size=30
    for start in range(len(out),len(rows),batch_size):
        part=rows[start:start+batch_size]
        texts=[r['question'].replace('?','').replace('!','').replace('.','')+'. QSEP The correct answer is '+r['correct_answer'] for r in part]
        translated=translate_batch(texts)
        for i,r in enumerate(part):
            line=translated[i]
            marker='QSEP'
            if marker not in line:raise RuntimeError(f'Missing translated answer marker: {line[:120]}')
            q,a=line.split(marker,1)
            answer_marker='სწორი პასუხია'
            if answer_marker in a:a=a.split(answer_marker,1)[1]
            else:a=a.replace('სწორი პასუხი არის','',1).replace('The correct answer is','',1)
            out.append({'q':q.strip().rstrip('.!؟?')+'?','a':a.strip().strip(':').strip(),'category':r['category']})
        Path('.matrix-build-cache.json').write_text(json.dumps(cache,ensure_ascii=False),encoding='utf-8')
        if (start//batch_size+1)%10==0 or start+batch_size>=len(rows):
            print(f'Translated {label}: {min(start+batch_size,len(rows))}/{len(rows)}',flush=True)
        time.sleep(.15)
    return out
def norm(s):return ''.join(c.lower() for c in s if 'ა'<=c<='ჰ')
def trigrams(s):
    a=norm(s); result=set()
    for i in range(len(a)):
        for j in range(i+1,len(a)):
            for k in range(j+1,len(a)):
                z=a[i]+a[j]+a[k]
                if len(set(z))>=2:result.add(z)
    return result

def allocate(rows,themes,capacity):
    # Maximum flow assigns each source question to exactly one theme.
    n=len(rows); m=len(themes); source=0; q0=1; t0=q0+n; sink=t0+m; graph=[[] for _ in range(sink+1)]
    def edge(a,b,cap):
        graph[a].append([b,cap,len(graph[b])]);graph[b].append([a,0,len(graph[a])-1])
    for qi,row in enumerate(rows):
        qnode=q0+qi;edge(source,qnode,1)
        eligible=trigrams(row['a'])
        for ti,theme in enumerate(themes):
            if theme in eligible:edge(qnode,t0+ti,1)
    for ti in range(m):edge(t0+ti,sink,capacity)
    flow=0
    while True:
        level=[-1]*len(graph);level[source]=0;queue=[source]
        for node in queue:
            for to,cap,_ in graph[node]:
                if cap and level[to]<0:level[to]=level[node]+1;queue.append(to)
        if level[sink]<0:break
        it=[0]*len(graph)
        def send(node,amount):
            if node==sink:return amount
            while it[node]<len(graph[node]):
                e=graph[node][it[node]];to,cap,rev=e
                if cap and level[to]==level[node]+1:
                    sent=send(to,min(amount,cap))
                    if sent:e[1]-=sent;graph[to][rev][1]+=sent;return sent
                it[node]+=1
            return 0
        while True:
            sent=send(source,1)
            if not sent:break
            flow+=sent
    if flow!=m*capacity:raise RuntimeError(f'Unique theme assignment failed: {flow}/{m*capacity}')
    assigned={theme:[] for theme in themes}
    for qi,row in enumerate(rows):
        qnode=q0+qi
        for to,cap,_ in graph[qnode]:
            if t0<=to<t0+m and cap==0:assigned[themes[to-t0]].append(row);break
    return assigned

def main():
    cache_path=Path('.matrix-build-cache.json')
    cache=json.loads(cache_path.read_text(encoding='utf-8')) if cache_path.exists() else {}
    cache.setdefault('source',{})
    pools={}
    for d,n in [('easy',900),('medium',900),('hard',450)]:
        if d not in cache['source']:
            cache['source'][d]=collect(d,n)
            cache_path.write_text(json.dumps(cache,ensure_ascii=False),encoding='utf-8')
        pools[d]=cache['source'][d]
    translated={d:translate_rows(rows,d,cache) for d,rows in pools.items()}
    counts={d:collections.Counter(t for q in rows for t in trigrams(q['a'])) for d,rows in translated.items()}
    vowels=set('აეიოუ')
    candidates=[t for t in set().union(*(set(c) for c in counts.values())) if t[0] not in vowels and t[1] in vowels and t[2] not in vowels and counts['easy'][t]>=30 and counts['medium'][t]>=30 and counts['hard'][t]>=15]
    candidates.sort(key=lambda t:(min(counts[d][t] for d in counts),sum(counts[d][t] for d in counts)),reverse=True)
    # Prefer readable themes from existing matrix where the independent question data supports them.
    preferred=['რინ','რის','რან','ლის','სარ','რონ','ლინ','ნინ','სან','მარ','მალ','ნარ','რალ','ნილ','სინ','ნის','ნან','რენ','ლან','მინ','რელ','სონ','მან','რას','დარ','სალ','რეს','მას','კარ','მონ']
    themes=[t for t in preferred if t in candidates]
    themes+= [t for t in candidates if t not in themes]
    themes=themes[:30]
    if len(themes)<30:raise RuntimeError(f'Only {len(themes)} eligible themes: {themes}')
    assigned={
        'easy':allocate(translated['easy'],themes,30),
        'medium':allocate(translated['medium'],themes,30),
        'hard':allocate(translated['hard'],themes,15),
    }
    result={t:[] for t in ('10','20','30','40','50')}
    for theme in themes:
        for diff,tierA,tierB in [('easy','10','20'),('medium','30','40')]:
            rows=random.sample(assigned[diff][theme],30)
            for tier,part in [(tierA,rows[:15]),(tierB,rows[15:])]:
                for i,q in enumerate(part,1):result[tier].append({'id':f'mx_{theme}_{tier}_{i:02d}','theme':theme,'q':q['q'],'a':q['a']})
        for i,q in enumerate(assigned['hard'][theme],1):result['50'].append({'id':f'mx_{theme}_50_{i:02d}','theme':theme,'q':q['q'],'a':q['a']})
    data=json.loads(DATA.read_text(encoding='utf-8'))
    data['matrixCategory']['category']='მატრიცა'
    data['matrixCategory']['pool']=result
    DATA.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('DONE themes:',','.join(themes),flush=True)
    print('COUNTS:',{t:len(result[t]) for t in result},flush=True)
    Path('src/data/MATRIX_ATTRIBUTION.md').write_text('''# Matrix question source\n\nThe new matrix question bank is translated and organized from Open Trivia Database community questions (https://opentdb.com/), licensed under Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0). The regular question categories remain the user-provided Georgian dataset.\n''',encoding='utf-8')
if __name__=='__main__':main()
