#include <iostream>
using namespace std;

int main()
{
    /*declearing varibles x and y, user input, declearing addition,subtraction, multiplicaion and division*/ 
    cout <<"simple Calculator"<<endl;
    int x,y;
    cout <<"Enter your first number"<<endl;
    cin>> x;
    cout <<"Enter your second number"<<endl;
    cin>> y;
    int choice;


    cout<< " Choose the arithmetic method you want to use\n"<<endl;
     
     
    cout << "1. Addition\n 2. Subtraction\n 3.Multiplication\n 4.Division"<<endl;
            
             
             
             
    cin>>choice;
    if(choice == 1){
    int sum= x+y;
    cout<< " The sum is="<<sum<<endl;
    }
    else if(choice == 2){
    int subtraction= x-y;
    cout << "The Difference is="<<subtraction<<endl;
    }
    else if (choice == 3){
    int product= x*y;
    cout<<"The Product is="<<product<<endl;
    }
    else if (choice == 4){
    int division= x/y;
    cout<< "The division is="<<division<<endl;
    } 
    else{
        cout << "You entered the wrong choice"<<endl;
    }
             


    return 0;

    
    
    
    
    ;


}