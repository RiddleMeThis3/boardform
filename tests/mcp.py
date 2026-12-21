"""Native integration test with an isolated window and an actual stdio MCP client."""
import json, os, subprocess, sys, time, uuid
binary=sys.argv[1]
env=dict(os.environ, BOARD_TEST_PORT=str(uuid.uuid4()))
client=subprocess.Popen([binary,'--mcp'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env)
app=None

def send(method,params=None,ident=1):
    request={'jsonrpc':'2.0','method':method,'params':params or {}}
    if ident is not None:
        request['id']=ident
    client.stdin.write(json.dumps(request)+'\n')
    client.stdin.flush()
    if ident is not None:
        reply=json.loads(client.stdout.readline())
        assert reply['id']==ident,reply
        return reply['result']

def call(name,args=None):
    return send('tools/call',{'name':name,'arguments':args or {}})

def value(result):
    assert not result.get('isError'),result
    return json.loads(result['content'][0]['text'])

def wait_for(name,test):
    for _ in range(500):
        if app.poll() is not None:
            raise RuntimeError('Editor exited before '+name)
        reply=call(name)
        if not reply.get('isError') and test(value(reply)):
            return value(reply)
        time.sleep(.08)
    raise RuntimeError('Timed out waiting for '+name)

try:
    assert send('initialize',{'protocolVersion':'2025-06-18'})['protocolVersion']=='2025-06-18'
    send('notifications/initialized',ident=None)
    assert send('ping')=={}
    tools={t['name']:t for t in send('tools/list')['tools']}
    assert len(tools)==5
    contract=tools['board_transcribe']['inputSchema']['properties']['graph']
    item=contract['properties']['nodes']['items']
    assert 'kind' in contract['properties'] and 'kind' not in contract['required']
    assert 'section' in item['properties'] and 'section' not in item['required']
    assert call('board_read')['isError']
    app=subprocess.Popen([binary],env=env)
    board=wait_for('board_read',lambda doc:doc['title']=='Product launch')
    assert 'photo' not in board and 'private context' not in str(board)
    assert call('board_photo')['isError']
    edit={'revision':board['revision'],'summary':'Rename the example','operations':[{'op':'title','text':'Via MCP'}]}
    assert value(call('board_propose',edit))['status']=='In review'
    wait_for('board_status',lambda s:s['status']=='Applied')
    assert call('board_propose',edit)['isError']
    edit['revision']=value(call('board_read'))['revision']
    edit['operations'][0]['text']='Discard me'
    assert value(call('board_propose',edit))['status']=='In review'
    wait_for('board_status',lambda s:s['photoShared'])
    photo=call('board_photo')
    assert photo['content'][1]['mimeType']=='image/jpeg'
    graph={'title':'External','nodes':[{'id':1,'label':'Test page','shape':'document','notes':[],
            'uncertain':False,'alternatives':[],'x':500,'y':500}],'arrows':[],'review':[]}
    assert call('board_transcribe',{'scanID':'outdated','graph':graph})['isError']
    assert value(call('board_transcribe',{'scanID':value(photo)['scanID'],'graph':graph}))['status']=='Scan in review'
    wait_for('board_status',lambda s:s['photoShared'] and not s['boardShared'])
    assert call('board_read')['isError']
    scan=value(call('board_photo'))['scanID']
    receipt=call('board_transcribe',{'scanID':scan,'graph':graph})
    assert value(receipt)['status']=='Scan in review'
    assert call('board_photo')['isError']
    assert app.wait(timeout=15)==0
    assert call('board_read')['isError']
    print('MCP integration passed')
finally:
    client.stdin.close()
    client.wait(timeout=5)
    if app and app.poll() is None:
        app.terminate()
        app.wait(timeout=5)
