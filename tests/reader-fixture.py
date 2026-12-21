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
assert len(pictures)==3
for data in pictures:
    assert data[:2]==b'\xff\xd8' and b'Exif\x00\x00' not in data
if 'SIMULATE_FAILURE' in prompt:
 print('rate limit',file=sys.stderr)
 sys.exit(1)
if 'SIMULATE_DELAY' in prompt:time.sleep(10)
def shape(i,label,x,y,role):
 return {'id':i,'section':'','label':label,'shape':role,'x':x,'y':y,'notes':['Read the top line'] if i==2 else [],'uncertain':i==2,'alternatives':['Access?'] if i==2 else []}
result={'kind':'diagram','title':'Handwriting sample','nodes':[shape(1,'Review',135,410,'process'),shape(2,'Assess?',475,410,'decision'),shape(3,'Review',851,410,'process'),shape(4,'',475,800,'document')],'arrows':[{'from':1,'to':2,'label':'','uncertain':False},{'from':2,'to':3,'label':'Yes','uncertain':False},{'from':4,'to':2,'label':'No','uncertain':True}],'review':['Check the bottom label.']}
assert set(result)==set(schema['required'])
for key in ('nodes','arrows'):
 for row in result[key]:assert set(row)==set(schema['properties'][key]['items']['required'])
respond(result)
