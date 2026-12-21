#!/usr/bin/python3
"""Offline substitutes for both provider CLIs. Verify the actual request."""
import base64, json, os, stat, sys, time
from pathlib import Path

args=sys.argv[1:]
prompt=sys.stdin.read()
assert not stat.S_IMODE(os.stat('.').st_mode) & 0o077
assert 'API_KEY' not in ''.join(os.environ.keys())
claude=args[0]=='-p'
if claude:
    assert '--strict-mcp-config' in args and '--safe-mode' in args
    assert args[args.index('--tools')+1]==''
    schema=json.loads(args[args.index('--json-schema')+1])
    content=json.loads(prompt)['message']['content']
    prompt=content[0]['text']
    pictures=[base64.b64decode(block['source']['data']) for block in content[1:]]
else:
    assert args[0]=='exec' and args[-1]=='-'
    assert '--ephemeral' in args and '--ignore-user-config' in args
    assert args[args.index('--sandbox')+1]=='read-only'
    assert 'shell_tool' in args and 'web_search="disabled"' in args
    schema=json.loads(Path(args[args.index('--output-schema')+1]).read_text())
    out=Path(args[args.index('--output-last-message')+1])
    pictures=[Path(args[i+1]).read_bytes() for i,a in enumerate(args) if a=='--image']

def respond(result):
    assert set(result)==set(schema['required'])
    if claude:
        print(json.dumps({'type':'result','structured_output':result,'is_error':False}))
    else:
        out.write_text(json.dumps(result))

if 'operations' in schema['properties']:
    assert not pictures and 'private context' not in prompt and 'example.test' not in prompt
    assert 'Test the selection' not in ' '.join(args)
    board=json.loads(prompt.splitlines()[-1])['board']
    node=board['shapes'][0]
    assert 'photo' not in board and node['details']=='Active details'
    respond({'revision':board['revision'],'summary':'Proposal','operations':[
        {'op':'label','id':node['id'],'text':'Discovery phase'},
        {'op':'notes','id':node['id'],'items':['Priorities']},
        {'op':'tone','id':node['id'],'value':'slate'}]})
    sys.exit()
assert 'Noisy OCR draft' not in prompt
assert 'Fixture vocabulary' in prompt and 'Fixture vocabulary' not in ' '.join(args)
for data in pictures:
    assert data[:2]==b'\xff\xd8' and b'Exif\x00\x00' not in data
if 'labels' in schema['properties']:
    assert not claude
    plan=json.loads(prompt.splitlines()[-1])
    assert 'Fixture vocabulary' in plan['context']
    assert 1 < len(pictures)==len(plan['views'])+1 <= 13
    assert all('notes' not in n for n in plan['nodes'])
    assert {n['id'] for n in plan['labels']}=={2,4}
    assert 'Assess?' not in prompt and 'Access?' not in prompt
    assert all(set(n)=={'id','images'} for n in plan['labels'])
    assert plan['nodes'][0]['label']=='Review' and plan['nodes'][1]['label']==''
    assert [a['id'] for a in plan['arrows']]==[3]
    for i,view in enumerate(plan['views'],2):
        assert view['image']==i
        for axis,size in [('x','w'),('y','h')]:
            assert 0<=view[axis]<view[axis]+view[size]<=1000
        jpeg=pictures[i-1]
        sof=jpeg.index(b'\xff\xc0')
        width=int.from_bytes(jpeg[sof+7:sof+9],'big')
        height=int.from_bytes(jpeg[sof+5:sof+7],'big')
        assert 0<min(width,height)<=max(width,height)<=1440
        assert abs(width/height-2*view['w']/view['h'])<.05
    if 'ZOOM_FAILURE' in prompt:
        sys.exit(1)
    if 'ZOOM_DELAY' in prompt:
        time.sleep(8)
    result={'labels':[],'arrows':[]}
    for kind in result:
        for item in plan[kind]:
            row={'id':item['id'],'image':item['images'][0],'evidence':'Visible <ink>',
                 'clear':'ZOOM_RESOLVE' in prompt}
            if kind=='labels':
                row['label']='Assess' if item['id']==2 else 'Evidence'
            else:
                row.update({'from':2,'to':4,'label':'No'})
            assert set(row)==set(schema['properties'][kind]['items']['required'])
            result[kind].append(row)
    respond(result)
    sys.exit()
assert len(pictures)==3
if 'SIMULATE_FAILURE' in prompt:
 print('rate limit',file=sys.stderr)
 sys.exit(1)
if 'SIMULATE_DELAY' in prompt:time.sleep(10)
def shape(i,label,x,y,role):
 return {'id':i,'section':'','label':label,'shape':role,'x':x,'y':y,'notes':['Read the top line'] if i==2 else [],'uncertain':i==2,'alternatives':['Access?'] if i==2 else []}
result={'kind':'diagram','title':'Handwriting sample','nodes':[shape(1,'Review',135,410,'process'),shape(2,'Assess?',475,410,'decision'),shape(3,'Review',851,410,'process'),shape(4,'',475,800,'document')],'arrows':[{'from':1,'to':2,'label':'','uncertain':False},{'from':2,'to':3,'label':'Yes','uncertain':False},{'from':4,'to':2,'label':'No','uncertain':True}],'review':['Check the bottom label.']}
if 'NO_FLAGS' in prompt:
    result['nodes'][-1]['label']='Name'
    for item in result['nodes']+result['arrows']:
        item['uncertain']=False
assert set(result)==set(schema['required'])
for key in ('nodes','arrows'):
 for row in result[key]:assert set(row)==set(schema['properties'][key]['items']['required'])
respond(result)
