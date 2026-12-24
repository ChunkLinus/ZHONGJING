export class Callback
{
    constructor()
    {
        this.callbacks = {}
    }

    addCallback(callbackName)
    {
        if (!(callbackName in this.callbacks))
            this.callbacks[callbackName] = []
    }

    addListener(callbackName, callbackFunc)
    {
        if (!(callbackName in this.callbacks))
            this.addCallback(callbackName)

        this.callbacks[callbackName].push(callbackFunc)
    }

    removeListener(callbackName, callbackFunc)
    {
        if (!(callbackName in this.callbacks))
            return

        let cb = this.callbacks[callbackName]
        let index = cb.indexOf(callbackFunc)
        if (index >= 0)
        {
            cb[index] = cb[cb.length - 1]
            cb.pop()
        }
    }

    triggerCallback(callbackName, result = null)
    {
        if (!(callbackName in this.callbacks))
            this.addCallback(callbackName)

        this.callbacks[callbackName].forEach(cb => cb(result))
    }
}
